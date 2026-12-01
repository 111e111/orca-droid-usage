# Droid Usage for Orca

See how much of your Factory Droid quota you’ve used without leaving Orca. The status bar shows three windows, for example `Droid 5h 0% · W 42% · M 17%`. Hover to see each window’s usage and time until reset (↻). The last section shows when the reading was updated. Click to refresh, or let the plugin update every two minutes.

## Install

Use Orca 1.4.248 or later on macOS or Windows. Install Factory Droid, sign in on the same computer, and confirm that `/limits` shows your usage in the English-language Droid terminal.

In Orca, open **Settings → Plugins**, search for **Droid Usage** by **111e111**, and install it. You can also install the tagged version from the terminal:

```sh
orca plugin install 111e111/orca-droid-usage@v1.1.2
```

Review the trusted-worker permission and follow Orca’s approval prompt. Open an Orca workspace to see the **Droid** status item. **5h**, **W**, and **M** give the percentages used in the five-hour, weekly, and monthly windows. When Droid reports that Core is active, the item shows **Droid Core**.

## If usage is unavailable

Hover over **Droid · unavailable** for the error. **Droid · stale** means the last refresh failed after an earlier reading succeeded. If Droid asks you to trust its quota workspace, open that folder in a terminal after the plugin’s first refresh:

**macOS**

```sh
cd "$HOME/Library/Caches/OrcaDroidUsage/workspace" && droid
```

**Windows PowerShell**

```powershell
Set-Location -LiteralPath (Join-Path $env:LOCALAPPDATA 'OrcaDroidUsage/workspace') -ErrorAction Stop
droid
```

Confirm the folder when prompted, run `/limits`, press Esc, and enter `/quit`. Click the Droid item in Orca to retry.

## How it reads usage

Orca runs the plugin’s worker with your user account’s permissions. The worker starts your installed Droid CLI in a dedicated workspace, reads its `/limits` screen through Orca’s bundled terminal component, then closes that terminal. Droid uses your existing Factory login. The worker disables hooks, IDE auto-connect, and cloud session sync for its quota sessions. To stop polling, disable **Droid Usage** in **Settings → Plugins**.

## Development

From the repository root, run `orca plugin validate .` to check the manifest and `orca plugin test .` to run the tests.

Released under the [MIT License](LICENSE).
