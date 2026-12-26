import sys
import glob
import time
import signal
import atexit
import argparse
import selectors
import threading
from evdev import InputDevice, categorize, ecodes
import rtmidi

CANDIDATE_DEVICE_PATTERNS = [
    '/dev/input/by-id/usb-Compx_2.4G_Wireless_Receiver*event*'
]

KEY_MAP = {
    # Row 0 (Keyboard Matrix Row 0)
    'KEY_SHIFTRIGHT': 70,   # A#4
    'KEY_RIGHTSHIFT': 70,
    'KEY_SLASH': 72,        # C5
    'KEY_PERIOD': 74,       # D5
    'KEY_DOT': 74,
    'KEY_COMMA': 76,        # E5
    'KEY_M': 78,            # F#5
    'KEY_N': 80,            # G#5
    'KEY_B': 82,            # A#5
    'KEY_V': 84,            # C6
    'KEY_C': 86,            # D6
    'KEY_X': 88,            # E6
    'KEY_Z': 90,            # F#6
    'KEY_SHIFTLEFT': 92,    # G#6
    'KEY_LEFTSHIFT': 92,
    'KEY_SHIFT': 92,

    # Row 1 (Keyboard Matrix Row 1)
    'KEY_ENTER': 63,        # D#4
    'KEY_QUOTE': 65,        # F4
    'KEY_APOSTROPHE': 65,
    'KEY_SEMICOLON': 67,    # G4
    'KEY_L': 69,            # A4
    'KEY_K': 71,            # B4
    'KEY_J': 73,            # C#5
    'KEY_H': 75,            # D#5
    'KEY_G': 77,            # F5
    'KEY_F': 79,            # G5
    'KEY_D': 81,            # A5
    'KEY_S': 83,            # B5
    'KEY_A': 85,            # C#6

    # Row 2 (Keyboard Matrix Row 2)
    'KEY_BRACKETRIGHT': 58, # A#3
    'KEY_RIGHTBRACE': 58,
    'KEY_CLOSEBRACE': 58,

    'KEY_BRACKETLEFT': 60,  # C4
    'KEY_LEFTBRACE': 60,
    'KEY_OPENBRACE': 60,
    'KEY_P': 62,            # D4
    'KEY_O': 64,            # E4
    'KEY_I': 66,            # F#4
    'KEY_U': 68,            # G#4
    'KEY_Y': 70,            # A#4
    'KEY_T': 72,            # C5
    'KEY_R': 74,            # D5
    'KEY_E': 76,            # E5
    'KEY_W': 78,            # F#5
    'KEY_Q': 80,            # G#5

    # Row 3 (Keyboard Matrix Row 3)
    'KEY_BACKSPACE': 51,    # D#3
    'KEY_DELETE': 51,
    'KEY_EQUAL': 53,        # F3
    'KEY_MINUS': 55,        # G3
    'KEY_0': 57,            # A3
    'KEY_9': 59,            # B3
    'KEY_8': 61,            # C#4
    'KEY_7': 63,            # D#4
    'KEY_6': 65,            # F4
    'KEY_5': 67,            # G4
    'KEY_4': 69,            # A4
    'KEY_3': 71,            # B4
    'KEY_2': 73,            # C#5
    'KEY_RIGHTALT': 81,     # A5
    'KEY_SPACE': 93,        # A6 (A7 with default +12 left-octave)
}

# Right-hand board keys send on MIDI Channel 2 (0x91/0x81) for Magenta color
# Left-hand board keys send on MIDI Channel 1 (0x90/0x80) for Cyan color
RIGHT_BOARD_KEYS = {
    # Row 0 Right
    'KEY_SHIFTRIGHT', 'KEY_RIGHTSHIFT', 'KEY_SLASH', 'KEY_PERIOD', 'KEY_DOT', 'KEY_COMMA', 'KEY_M', 'KEY_N',
    # Row 1 Right
    'KEY_ENTER', 'KEY_QUOTE', 'KEY_APOSTROPHE', 'KEY_SEMICOLON', 'KEY_L', 'KEY_K', 'KEY_J',
    # Row 2 Right
    'KEY_BRACKETRIGHT', 'KEY_RIGHTBRACE', 'KEY_CLOSEBRACE', 'KEY_BRACKETLEFT', 'KEY_LEFTBRACE', 'KEY_OPENBRACE', 'KEY_P', 'KEY_O', 'KEY_I', 'KEY_U',
    # Row 3 Right
    'KEY_BACKSPACE', 'KEY_DELETE', 'KEY_EQUAL', 'KEY_MINUS', 'KEY_0', 'KEY_9', 'KEY_8',
    'KEY_RIGHTALT',
}


def find_available_keyboards():
    """Find all event devices in /dev/input/by-id/"""
    found = []
    all_by_id = sorted(glob.glob('/dev/input/by-id/*event*'))
    for path in all_by_id:
        try:
            dev = InputDevice(path)
            name = dev.name
            dev.close()
            found.append((path, name))
        except Exception:
            found.append((path, "Unknown (Busy or Inaccessible)"))
    return found


def resolve_device_paths(requested_paths=None):
    """Auto-resolve all matching keyboard/NKRO event interfaces."""
    if requested_paths:
        return requested_paths

    # Match all event interfaces belonging to the target receiver (e.g., kbd + if01 NKRO)
    matched = []
    for pattern in CANDIDATE_DEVICE_PATTERNS:
        for path in sorted(glob.glob(pattern)):
            if path not in matched:
                matched.append(path)
    if matched:
        return matched

    # Fallback to any non-internal kbd devices in by-id
    all_kbds = sorted(glob.glob('/dev/input/by-id/*kbd*'))
    external_kbds = [p for p in all_kbds if 'AT_Translated' not in p]
    if external_kbds:
        return external_kbds

    return [all_kbds[0]] if all_kbds else []


def parse_args():
    parser = argparse.ArgumentParser(description="Keyboard to Virtual MIDI Device Converter")
    parser.add_argument(
        "-t", "--transpose",
        type=int,
        default=0,
        help="Transpose offset in semitones (e.g., -36, -24, -12, 12). Default is 0."
    )
    parser.add_argument(
        "-v", "--velocity",
        type=int,
        default=110,
        help="MIDI Note-On velocity / volume (1-127). Default is 110."
    )
    parser.add_argument(
        "--left-octave",
        type=int,
        default=12,
        help="Octave shift for left board in semitones (e.g. 0 or 12). Default is 12."
    )
    parser.add_argument(
        "-d", "--device",
        action="append",
        default=None,
        help="Path(s) to input device(s). Can be specified multiple times. Auto-detects all receiver interfaces if omitted."
    )
    parser.add_argument(
        "-l", "--list",
        action="store_true",
        help="List all detected input devices and exit."
    )
    parser.add_argument(
        "--no-gui",
        action="store_true",
        help="Run in terminal without the status indicator window."
    )
    return parser.parse_args()


def setup_midi_outputs():
    """Setup Virtual MIDI port and Midi Through connections for seamless browser Web MIDI integration."""
    outputs = []

    # 1. Open Dedicated Virtual Port
    try:
        virt_out = rtmidi.MidiOut()
        virt_out.open_virtual_port("Mechanical MIDI Keyboard")
        outputs.append((virt_out, "Virtual Port 'Mechanical MIDI Keyboard'"))
    except Exception as e:
        print(f"[Warning] Could not open virtual port: {e}")

    # 2. Also open Midi Through / WebMIDI ports so browser receives events immediately
    try:
        probe = rtmidi.MidiOut()
        available_ports = probe.get_ports()
        for idx, port_name in enumerate(available_ports):
            if "Midi Through" in port_name:
                out = rtmidi.MidiOut()
                out.open_port(idx)
                outputs.append((out, f"ALSA Port {idx} ({port_name})"))
        del probe
    except Exception as e:
        print(f"[Warning] Could not enumerate ALSA ports: {e}")

    return outputs


def main(args=None, stop_event=None, on_status=None):
    if args is None:
        args = parse_args()

    def fail(msg):
        print(msg)
        if on_status:
            on_status(msg.splitlines()[0], is_error=True)
            return
        sys.exit(1)

    if args.list:
        print("Detected Input Devices:")
        for path, name in find_available_keyboards():
            print(f"  {path} -> {name}")
        return

    transpose = args.transpose
    velocity = max(1, min(127, args.velocity))
    left_octave_shift = args.left_octave
    device_paths = resolve_device_paths(args.device)

    if not device_paths:
        print("Use --list to see all available devices.")
        return fail("[Error] No keyboard input device found.")

    # Setup MIDI outputs
    midi_outputs = setup_midi_outputs()
    if not midi_outputs:
        return fail("[Error] Failed to initialize MIDI output ports.")

    # Open and grab ALL matching input interfaces
    devices = []
    sel = selectors.DefaultSelector()

    for path in device_paths:
        try:
            dev = InputDevice(path)
            dev.grab()
            devices.append(dev)
            sel.register(dev, selectors.EVENT_READ)
            print(f"Grabbed: {path} ({dev.name})")
        except OSError as e:
            if e.errno == 16:  # Device or resource busy
                print(f"[Warning] Device {path} is BUSY [Errno 16] (already grabbed by another process).")
            else:
                print(f"[Warning] Failed to open device {path}: {e}")
        except Exception as e:
            print(f"[Warning] Failed to open device {path}: {e}")

    if not devices:
        print("If another instance is running, stop it with: pkill -f midi.py")
        sel.close()
        for out, _ in midi_outputs:
            try:
                out.close_port()
            except Exception:
                pass
        return fail("[Error] Could not grab any input devices.")

    def broadcast_midi(msg):
        for out, _ in midi_outputs:
            try:
                out.send_message(msg)
            except Exception:
                pass

    DEBOUNCE_RELEASE_SEC = 0.01
    active_notes = {}
    pending_releases = {}
    cleaned_up = False

    def flush_pending_releases():
        if not pending_releases:
            return
        now = time.monotonic()
        expired = [k for k, deadline in pending_releases.items() if now >= deadline]
        for k in expired:
            pending_releases.pop(k, None)
            if k in active_notes:
                prev_note, prev_off_cmd = active_notes.pop(k)
                broadcast_midi([prev_off_cmd, prev_note, 0])

    def cleanup():
        nonlocal cleaned_up
        if cleaned_up:
            return
        cleaned_up = True

        # Flush any still-held notes so WebMIDI / DAW doesn't get stuck notes
        for prev_note, prev_off_cmd in active_notes.values():
            broadcast_midi([prev_off_cmd, prev_note, 0])
        active_notes.clear()

        sel.close()

        for out, _ in midi_outputs:
            try:
                out.close_port()
            except Exception:
                pass

        for dev in devices:
            try:
                dev.ungrab()
                dev.close()
            except Exception:
                pass

        if devices:
            print("\nKeyboard interfaces released.")

    atexit.register(cleanup)
    if threading.current_thread() is threading.main_thread():
        signal.signal(signal.SIGTERM, lambda s, f: sys.exit(0))

    print("start")
    if on_status:
        on_status("● MIDI Keyboard is ON", is_error=False)

    # Event Loop across all grabbed interfaces
    try:
        while stop_event is None or not stop_event.is_set():
            flush_pending_releases()
            if pending_releases:
                next_deadline = min(pending_releases.values())
                select_timeout = max(0.001, min(0.2, next_deadline - time.monotonic()))
            else:
                select_timeout = 0.2

            for key, _ in sel.select(timeout=select_timeout):
                dev = key.fileobj
                try:
                    events = dev.read()
                except OSError:
                    continue

                for event in events:
                    if event.type == ecodes.EV_KEY:
                        key_event = categorize(event)
                        keycodes = (
                            key_event.keycode
                            if isinstance(key_event.keycode, list)
                            else [key_event.keycode]
                        )
                        matched_key = next((k for k in keycodes if k in KEY_MAP), None)

                        if matched_key:
                            is_right = matched_key in RIGHT_BOARD_KEYS
                            octave_offset = left_octave_shift if not is_right else 0

                            base_note = KEY_MAP[matched_key]
                            note = max(0, min(127, base_note + transpose + octave_offset))

                            # Left board  -> Channel 2 (0x91 / 0x81)
                            # Right board -> Channel 1 (0x90 / 0x80)
                            note_on_cmd = 0x90 if is_right else 0x91
                            note_off_cmd = 0x80 if is_right else 0x81

                            if key_event.keystate == key_event.key_down:
                                if matched_key in pending_releases:
                                    pending_releases.pop(matched_key)
                                    continue
                                if matched_key in active_notes:
                                    continue

                                active_notes[matched_key] = (note, note_off_cmd)
                                broadcast_midi([note_on_cmd, note, velocity])

                            elif key_event.keystate == key_event.key_up:
                                if matched_key in active_notes:
                                    if matched_key not in pending_releases:
                                        pending_releases[matched_key] = time.monotonic() + DEBOUNCE_RELEASE_SEC
                                else:
                                    broadcast_midi([note_off_cmd, note, 0])

            flush_pending_releases()

    except KeyboardInterrupt:
        pass
    finally:
        cleanup()


def run_with_gui(args):
    import gi
    gi.require_version("Gtk", "4.0")
    from gi.repository import Gtk, Gdk, GLib

    stop_event = threading.Event()
    app = Gtk.Application(application_id="io.github.bob1482.midi")

    def on_activate(gtk_app):
        win = Gtk.ApplicationWindow(application=gtk_app)
        win.set_title("MIDI")
        win.set_decorated(False)
        win.set_resizable(False)
        win.add_css_class("pill-window")

        css = Gtk.CssProvider()
        css.load_from_data(
            b"window.pill-window { background: transparent; box-shadow: none; }"
            b".pill-bar { background-color: #242424; border-radius: 14px; "
            b"border: 1px solid rgba(255, 255, 255, 0.14); padding: 6px 10px; }"
            b".dot-starting { color: #71717a; font-size: 14px; }"
            b".dot-on { color: #22c55e; font-size: 14px; }"
            b".dot-err { color: #ef4444; font-size: 14px; }"
        )
        Gtk.StyleContext.add_provider_for_display(
            Gdk.Display.get_default(),
            css,
            Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION,
        )

        pill = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12)
        pill.add_css_class("pill-bar")

        dot = Gtk.Label(label="●")
        dot.add_css_class("dot-starting")

        close_btn = Gtk.Button.new_from_icon_name("window-close-symbolic")
        close_btn.add_css_class("circular")
        close_btn.add_css_class("flat")
        close_btn.connect("clicked", lambda _b: win.close())

        pill.append(dot)
        pill.append(close_btn)

        handle = Gtk.WindowHandle()
        handle.set_child(pill)
        win.set_child(handle)

        def on_status(msg, is_error=False):
            def _update():
                dot.remove_css_class("dot-starting")
                dot.remove_css_class("dot-on")
                dot.remove_css_class("dot-err")
                dot.add_css_class("dot-err" if is_error else "dot-on")
                if is_error:
                    win.set_title(msg)
                    dot.set_tooltip_text(msg)
                return False

            GLib.idle_add(_update)

        worker = threading.Thread(
            target=main,
            args=(args, stop_event, on_status),
            daemon=True,
        )

        def on_close(_win):
            stop_event.set()
            worker.join(timeout=1.0)
            return False

        win.connect("close-request", on_close)
        worker.start()
        win.present()

    app.connect("activate", on_activate)
    app.run(None)


if __name__ == '__main__':
    cli_args = parse_args()
    if cli_args.list or cli_args.no_gui:
        main(cli_args)
    else:
        run_with_gui(cli_args)
