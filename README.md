# LunarPeak — Fast, Offline-First Puffco BLE Controller for macOS & iOS

A lightweight, zero-cloud Bluetooth controller for **Puffco Peak Pro (V1, V2, 3DXL)** and **New Proxy** — available as both a **native macOS desktop app (`.dmg` for Apple Silicon & Intel)** and an **iOS Web Bluetooth app** (via Path Browser / Bluefy).

No account login. No loading spinners. Works completely offline.

## macOS Desktop App (macOS 27 Golden Gate / Apple Silicon & Intel)

Built on **Electron 45 (Chromium 156)** for native **macOS 27 Golden Gate** compatibility (native Apple Silicon `arm64`, zero WindowServer GPU lag, full CoreBluetooth support).

### Option A — 1-Line Install (No "Apple could not verify" popup)
Open **Terminal** and paste:
```bash
curl -fsSL https://iitzlunarttv.github.io/lunarpeak/install-mac.sh | bash
```
This automatically downloads the right build for your Mac, installs `LunarPeak.app` into `/Applications`, clears any quarantine attributes, and launches LunarPeak.

### Option B — Manual `.dmg` Download
1. Download the latest installer from **[GitHub Releases](https://github.com/iitzlunarttv/lunarpeak/releases/latest)**:
   - **Apple Silicon (macOS 27 Golden Gate / M1 / M2 / M3 / M4 / M5):** `LunarPeak-*-arm64.dmg`
   - **Intel Mac (macOS 15–26):** `LunarPeak-*-x64.dmg`
2. Open the `.dmg` and drag **LunarPeak** into **Applications**.
3. If macOS says *"Apple could not verify LunarPeak is free of malware"*:
   - Click **Done** (not *Move to Trash*), then go to **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**.
   - **Or** run `xattr -cr /Applications/LunarPeak.app` in Terminal.
4. Grant **Bluetooth** permission when macOS asks (or enable **LunarPeak** in **System Settings → Privacy & Security → Bluetooth**), hold your Puffco button ~6 seconds until it pulses **blue**, and press **`⌘K`** (or click **Connect Puffco**).

## How to Use on iPhone / iPad

1. Install **Path Browser** or **Bluefy** from the iOS App Store (Apple Safari does not implement Web Bluetooth).
2. Close the official Puffco app (Puffco devices only accept one active Bluetooth connection at a time).
3. Put your Puffco into pairing mode: **hold the power button ~6 seconds until the light pulses blue**.
4. Open **https://iitzlunarttv.github.io/lunarpeak/** in Path Browser or Bluefy.
5. Tap **Connect Puffco** and accept the iOS Bluetooth pairing prompt.

> Tip: Open **https://iitzlunarttv.github.io/lunarpeak/?demo** (Peak Pro 3DXL) or `?demo=proxy` (New Proxy) to launch the built-in interactive hardware simulator without a physical device.

## What Works Better Than the Official App

- **Universal Auto-Detect BLE Engine**: Automatically speaks **LORAX Peak Pro** (`pikachoid`), **LORAX New Proxy** (`toad`), and **Legacy GATT** (pre-AB Peak Pro firmware with Firmware X `0xE0` auth). Includes automatic OS bonding trigger and broad-scan fallback for iOS BLE browsers.
- **Zero Cloud Bloat & Auto-Reconnect**: Instant startup, cached offline with a PWA Service Worker, and automatic reconnection if BLE drops.
- **Pro Session Console**: Calibrated radial thermal dial, live chamber temperature curve, one-tap Start/Stop, instant active-session `+Temp`, `+Time`, and `Combo` boost controls, plus synthesized Web Audio + vibration Ready chimes.
- **Complete 3DXL & Profile Studio**: Edit all 4 on-device hardware slots (including **3DXL Vapor Control**: Standard `0.0` / High `0.5` / Max `1.0` / XL `1.5`), browse curated concentrate templates, build a stepped 4-slot pack in one tap, save unlimited profiles to your local **Profile Vault**, and export/import JSON backups.
- **Mood Lights, 4-Zone Brightness & Limited-Edition Themes**: Full RGB + animation studio (`Steady`, `Breathing`, `Rising`, `Circling`, `Slow Orbit`), instant Stealth & Lantern shortcuts, independent 4-zone Peak Pro LED brightness sliders, and 6 hardware-inspired app themes (**Onyx**, **Pearl**, **Flourish**, **Desert**, **Guardian**, **Daybreak**).
- **Hidden Telemetry & Battery Preservation**: View lifetime dabs, dabs/day, approximate dabs remaining on battery, live heater watts, battery voltage/temp, chamber type, resettable trip odometer, Ready Mode (Power Dock) picker, and **80% Battery Preservation** charge limiter.

## Local Development

Zero build step and zero dependencies:

```bash
python3 -m http.server 8765
```

Open `http://localhost:8765` in Chrome/Edge (or `http://localhost:8765/?demo` to test the simulator).

## Disclaimer

Not affiliated with or endorsed by Puffco. Use only with devices you own.
