<div align="center">

<img src="docs/icon.png" width="112" alt="">

# Brimcast

**iPhone screen mirroring for Windows that fills your monitor.**

[![Release](https://img.shields.io/github/v/release/hvuuuu/Brimcast)](https://github.com/hvuuuu/Brimcast/releases/latest)
[![Build](https://github.com/hvuuuu/Brimcast/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/hvuuuu/Brimcast/actions/workflows/build.yml)
[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)

[Download](https://github.com/hvuuuu/Brimcast/releases/latest) | [Report a problem](https://github.com/hvuuuu/Brimcast/issues) | [Tiếng Việt](docs/README.vi.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/app-dark.png">
  <img src="docs/app-light.png" width="820" alt="The Brimcast window: a preview of the monitor, picture modes, quality presets and screen settings">
</picture>

</div>

An iPhone screen is wider than a monitor, so a mirrored video normally ends up with black bars on every side. Brimcast finds those bars, removes them and scales the video to the edges of your screen.

It is free and open source, with no ads and no account, and there is nothing to install on the iPhone.

## Features

- **Fills the screen.** Black bars are detected and cropped live. Widescreen films keep their proportions.
- **Remembers how you watch.** Videos, games and upright use each keep their own picture mode.
- **Up to 4K at 60 fps.** Pick a preset or set the resolution and frame rate yourself. If the PC or wifi can't keep up, Auto asks for less at the next connection.
- **YouTube without mirroring.** Tap AirPlay in the YouTube app and the PC loads the video itself.
- **Works with your monitor.** Choose the screen and its display mode. Your original mode comes back afterwards.
- **Updates itself.** New versions download in the background and install in place, with your settings kept.
- **English and Vietnamese**, in light and dark.

## Getting started

You need a 64-bit Windows 10 or 11 PC and an iPhone on the same wifi network.

1. Download `Brimcast-Setup-<version>.exe` from the [latest release](https://github.com/hvuuuu/Brimcast/releases/latest) and run it.
2. Open Brimcast.
3. On the iPhone, open Control Center, tap **Screen Mirroring** and choose **Brimcast**.

> [!NOTE]
> The installer isn't code-signed yet, so Windows SmartScreen shows a warning. Choose **More info**, then **Run anyway**. Every release includes `SHA256SUMS.txt` if you want to verify the download.

A portable zip is also available. It tells you about new versions but doesn't install them.

Brimcast was called Kin Man up to version 0.3.0. Updating from it keeps your settings.

## Picture modes

| Mode | What it does |
| --- | --- |
| **Auto** | Fills the screen in landscape. Videos lose their black bars; games and apps keep every edge and are stretched to fit (about 22% taller on a 16:9 screen). |
| **Fit** | Shows every corner of the iPhone screen, black bars included. |
| **Fill** | Covers the whole screen and trims the edges. |
| **Stretch** | Covers the whole screen and distorts the picture. |

### Keyboard shortcuts

These work while the picture window is active.

| Key | Action |
| --- | --- |
| `F1` | Show or hide the shortcut keys on the picture |
| `F2` | Show or hide stats |
| `F3` | Change the picture mode for what's showing |
| `F5` | Reconnect at a lower quality, when Brimcast offers it |
| `F8` | Switch mouse and keyboard between the iPhone and Windows, when control is set up |
| `F11` | Toggle full screen |

## Troubleshooting

**The iPhone can't see the PC.** Turn off VPN on both devices and make sure they are on the same network. Guest wifi often hides devices from each other. If Windows asks about the firewall, choose **Allow**.

**The picture is black in Netflix.** Netflix and other apps with protected video block mirroring. Brimcast can't change that.

**The picture isn't 4K.** Brimcast asks for 4K, but the iPhone decides what to send. The app shows the resolution it actually receives.

**A quality change has no effect.** The resolution is fixed when the iPhone connects, so start Screen Mirroring again.

**Something else.** Choose **Report a problem** in the app to save a log to your Downloads folder, then attach it to an [issue](https://github.com/hvuuuu/Brimcast/issues). The PC name, iPhone name and network addresses are removed from the log, and nothing is sent automatically.

Brimcast only receives the picture and sound. It can't control the iPhone.

## Building from source

The app in `app/` is built with Electron and React. The receiver in `engine/` is [UxPlay](https://github.com/FDH2/UxPlay) with a small patch, plus the code in `engine/km/` that detects black bars, crops the picture and manages the display.

```sh
# On Linux or WSL: cross-compile the receiver into dist-engine/
engine/build.sh

# On Windows: package the app into app/dist/
cd app
npm ci
npm run dist
```

The packages that `build.sh` needs are listed at the top of the script.

### Tests

| Command | What it covers |
| --- | --- |
| `npm test` in `app/` | App logic |
| `engine/tests/windows_check.py` | Runs the receiver on Windows and measures where the picture lands on screen |
| `engine/tests/fake_iphone.py` | Acts as an iPhone and streams to the receiver over the network |
| `engine/tests/switch_check.py` | Switches repeatedly between mirroring and YouTube playback |
| `app/test/installed.ps1` | Installs, runs, updates and removes the app |

The clips in `samples/` imitate an iPhone stream. They are generated by `engine/tests/make_samples.py` and also power **Play a test on screen** in the app.

## License

Brimcast is released under the [GPL-3.0-or-later](LICENSE) license. Bundled software is listed in [THIRD-PARTY.md](THIRD-PARTY.md).

Brimcast is not affiliated with Apple. AirPlay and iPhone are trademarks of Apple Inc.
