# Annotating Workspace pages

Point at something on a Workspace page, say what should change, and hand the
notes to an agent in one prompt. Each note gets a screenshot of the marked
area, so the agent sees exactly what you saw.

Annotation works in the desktop app on HTML tabs, including a one-file wiki.
Markdown tabs are planned next. It is not available on the phone or in a
browser preview.

## Making notes

1. Open a card tab and choose **Annotate** in the top bar. A review panel opens
   beside the page.
2. Choose how to point:
   - **Element**: hover highlights a paragraph, picture, table row or card;
     click it.
   - **Box**: drag a rectangle over an area.
   - **Text**: select the words you mean.
   - **Point**: click a spot. On a picture it keeps the point's position in the
     image; on a 3D model of the shared viewer it keeps the model and the point
     on its surface.
3. A numbered pin appears and the note opens in the panel with its screenshot.
   Type what should change, or use the microphone to dictate it. Paste an
   image (Ctrl+V) or use **Image** for a reference, and **Link** to name a
   wiki page or a project file.
4. **Esc** or the panel's close button leaves annotation. The notes and pins
   stay for the next time.

While annotating, clicks mark instead of following links or turning 3D views.

## Sending the notes

**Send** puts the tab's open notes into one prompt and types it into the chat
selected in the Chats window, without pressing Enter. Read it there, add to it
if you like, and send it yourself. With no chat selected, choose one from the
list, or **New chat**, which starts a chat in the Workspace folder with the
notes as its first message.

The prompt numbers the notes like the pins, names where each one is (the page,
the nearest heading, the source file when the page is generated, the quoted
text) and gives the path of each screenshot and reference image. Claude Code
attaches those images to the message by itself.

## Notes the agent finishes

Each tab's notes live in `workspace/<card folder>/reviews/<tab>/review.json`,
with the screenshots and images beside it. Git ignores these folders.

The prompt asks the agent to set a finished note's `"status"` to `"done"` with a
one-line `"reply"` in that file. The panel follows the file, so done notes turn
green with the reply. An agent that cannot write there (a sandboxed chat in
another folder) lists its replies in the chat instead; mark those notes **Done**
yourself. **Reopen** sends a note again with the next batch, and **Clear done
notes** removes finished notes and their files.

## For page authors

Pages need nothing special. To point agents at the real source of a generated
page, put `data-source="path/from/the/workspace"` on an element around the
content; the nearest one is sent with each note. A one-file wiki that marks
its pages as `<section class="wiki-page" id="…" aria-labelledby="…">` gets the
page and its menu title too, and selecting a note on another page switches
the wiki to it.

## Safety

The annotation layer is part of the desktop report prelude, which the app adds
to every HTML report it shows. It stays inactive until the app switches it on,
takes orders only from the app's own origin, and accepts only a person's own
mouse and keyboard input. Pages still cannot type into chats: only the panel
does, only into the input box, and only when you choose Send. Screenshots are
taken by the desktop app itself (WebView2 on Windows; other systems do not
capture yet and save notes without one).
