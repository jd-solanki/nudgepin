# Chrome Web Store listing

Text to paste into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole). The name and the short summary come from the manifest.

## Store listing tab

**Category:** Developer Tools

**Description:**

> Point at what should change, and give your AI the full picture.
>
> Nudgepin lets you leave comments on any web page, like comments in a design tool. When you are done, copy them all with one button and paste them into your AI app.
>
> HOW IT WORKS
> 1. Press the toolbar icon, then "Add comment".
> 2. Click an item, or select some text, and write what should change.
> 3. Go on to other pages. Your comments collect in one list.
> 4. Press "Copy and clear", then paste.
>
> WHAT YOUR AI GETS
> • Your comments, with the page address, the item's CSS selector, its text and its size.
> • One picture with a numbered screenshot for each comment, and any picture you pasted.
>
> GOOD TO KNOW
> • Pins stay on the page until you copy or delete them.
> • Undo brings back the last copy or delete.
> • Keyboard shortcut: Alt+Shift+C.
>
> PRIVATE
> Your comments stay in your browser. No account, no server, no tracking.

**Screenshots:** `screenshot-1.png` and `screenshot-2.png` in this folder.

## Privacy tab

**Single purpose:**

> Leave comments on items of a web page, and copy those comments with screenshots to the clipboard, to use in an AI prompt.

**Permission justification:**

| Permission | Text |
| --- | --- |
| Host permission (`<all_urls>`) | The user can comment on any website, so the comment tool must work on any page. It shows the user's saved pins when they come back to a page, and takes a screenshot of the item when the user adds a comment. |
| `storage` | Saves the user's comments in the browser until they copy or delete them. |
| `unlimitedStorage` | Each comment has a screenshot, so a long review can pass the default storage limit. |
| `clipboardWrite` | Puts the comments and their picture on the clipboard when the user presses "Copy and clear". |
| `contextMenus` | Adds "Add comment" to the right-click menu of a page, and "Undo last copy or delete" to the menu of the toolbar icon. |
| `scripting` | Starts the comment tool in tabs that were open before the extension was installed or updated. |

**Remote code:** No.

**Data usage:** tick **Web history** (addresses of the pages with comments) and **Website content** (text and screenshots). The data stays on the user's computer, but the store asks to declare it also in that case. Then tick all three statements below the list.

**Privacy policy URL:** the link to `PRIVACY.md` in the public GitHub repository.
