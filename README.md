# Nudgepin

Leave comments on any web page, then paste them all into your AI app.

Explaining a UI change in words is slow: "the grey button under the title, no, the other one". With Nudgepin you click the button and write "make this green". Your AI gets the comment, a screenshot and the exact element.

![A web page with two numbered pins, and an open comment box on a button](store/screenshot-1.png)

## Install

Nudgepin is not in the Chrome Web Store yet. Until then, add it by hand:

1. Download the zip from the [latest release](https://github.com/jd-solanki/nudgepin/releases/latest) and unzip it. Keep the folder, because Chrome runs the extension from there.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder.
4. Click the puzzle icon in the toolbar and pin Nudgepin.

You need Chrome 157 or newer.

## Use

1. Press the Nudgepin icon, then **Add comment**.
2. Click an item, or select some text.
3. Write what should change and press `Enter`. You can also paste a picture into the comment.
4. Comment on as many items and pages as you like. The icon shows the count.
5. Press the icon to see your list, then **Copy and clear**.
6. Paste into your AI app.

![The list of comments with their screenshots, and the Copy and clear button](store/screenshot-2.png)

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

<img src="store/ai-picture.png" alt="Two numbered cards, each with a comment and a screenshot of the outlined item" width="420">

Some apps keep only the text or only the picture when you paste. That is why the comments are in both. In Claude Code on a Mac, `Cmd+V` pastes the text and `Ctrl+V` the picture.

## Privacy

Your comments and screenshots stay in your browser. Nudgepin has no account or server, and sends nothing over the network. It asks for access to all sites because you can comment on any of them. The [privacy policy](PRIVACY.md) lists what it stores.

## Limits

- Chrome does not let extensions run on its own pages, such as `chrome://settings` or the Chrome Web Store.
- Content embedded from another page (an iframe) counts as one item. You cannot pick the things inside it.
- With many comments, each screenshot in the picture gets small. The text stays complete.

## Help

Found a bug, or missing something? [Open an issue](https://github.com/jd-solanki/nudgepin/issues). To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).
