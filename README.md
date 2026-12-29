# Nudgepin

Leave comments on any web page, then paste them all into your AI app.

Explaining a UI change in words is slow: "the grey button under the title, no, the other one". With Nudgepin you click the button and write "make this green". Your AI gets the comment, a screenshot and the exact element.

![A web page with two numbered pins, and an open comment box on a button](docs/images/screenshot-1.png)

## Install

You need Chrome 157 or newer. First, run one command. It downloads Nudgepin and copies its folder path for you.

On a Mac or on Linux, in a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/jd-solanki/nudgepin/main/public/helper.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/jd-solanki/nudgepin/main/public/helper.ps1 | iex
```

Then add Nudgepin to Chrome. You do this only once:

1. Open `chrome://extensions` and turn on **Developer mode**. Leave it on: Chrome turns Nudgepin off without it.
2. Click **Load unpacked**.
3. Go to the folder that the command shows. The command also tells you which keys to press.
4. Select the folder.
5. Click the puzzle icon in the toolbar and pin Nudgepin.

### Updates

Nudgepin updates itself. A small background job looks for a new release every six hours and replaces the files. Nudgepin then restarts by itself, but never while you are adding comments. Your comments stay.

<details>
<summary>What the command changes on your computer</summary>

| | Folder of the extension | Background job |
| --- | --- | --- |
| Mac | `~/Library/Application Support/Nudgepin` | `io.github.jd-solanki.nudgepin` in `~/Library/LaunchAgents` |
| Linux | `~/.local/share/nudgepin` | `nudgepin.timer` in `~/.config/systemd/user` |
| Windows | `%LOCALAPPDATA%\Nudgepin` | `Nudgepin update` in Task Scheduler |

Your Mac may show a message about the background job. On Windows, a small window may flash when it runs.

You can read the scripts first: [helper.sh](public/helper.sh) and [helper.ps1](public/helper.ps1). New versions come straight from this repository, and Google does not review them.

</details>

On Linux, the updates need systemd, which most distributions have. A browser from Snap or Flatpak may not be able to open the folder.

### Uninstall

Run this on a Mac or on Linux:

```sh
curl -fsSL https://raw.githubusercontent.com/jd-solanki/nudgepin/main/public/helper.sh | sh -s uninstall
```

Or this on Windows:

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/jd-solanki/nudgepin/main/public/helper.ps1))) uninstall
```

Then remove the Nudgepin card in `chrome://extensions`.

## Use

1. Press the Nudgepin icon, then **Add comment**.
2. Click an item, or select some text.
3. Write what should change and press `Enter`. You can also paste a picture into the comment.
4. Comment on as many items and pages as you like. The icon shows the count.
5. Press the icon to see your list, then **Copy and clear**.
6. Paste into your AI app.

![The list of comments with their screenshots, and the Copy and clear button](docs/images/screenshot-2.png)

To change or delete a comment, click its pin on the page. If you copied too early, press **Undo** in the list, or right-click the icon and choose **Undo last copy or delete**.

### Shortcuts

| Key | What it does |
| --- | --- |
| `Alt+Shift+C` (`Option+Shift+C` on a Mac) | Start or stop adding comments |
| `Enter` | Save the comment |
| `Shift+Enter` | New line |
| `Esc` | Close the comment box, then stop adding comments |

You can change the first one in `chrome://extensions/shortcuts`. Right-click on a page also has **Add comment**.

## What your AI gets

One copy holds text and a picture. The text has the details of each comment:

```markdown
### Comment 2

Make this button green, so people see it first.

- Element: `<button>`
- Selector: `.buy`
- Current text: "Start a subscription"
- Size: 209 × 48 px
```

The picture shows every comment next to its screenshot:

<img src="docs/images/ai-picture.png" alt="Two numbered cards, each with a comment and a screenshot of the outlined item" width="420">

Some apps keep only the text or only the picture when you paste. That is why the comments are in both. In Claude Code on a Mac, `Cmd+V` pastes the text and `Ctrl+V` the picture.

## Privacy

Your comments and screenshots stay in your browser. Nudgepin has no account or server, and the extension sends nothing over the network. The background job asks GitHub for the latest release. It asks for access to all sites because you can comment on any of them. The [privacy policy](PRIVACY.md) lists what it stores.

## Limits

- Chrome does not let extensions run on its own pages, such as `chrome://settings`.
- Content embedded from another page (an iframe) counts as one item. You cannot pick the things inside it.
- With many comments, each screenshot in the picture gets small. The text stays complete.

## Help

Found a bug, or missing something? [Open an issue](https://github.com/jd-solanki/nudgepin/issues). To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).
