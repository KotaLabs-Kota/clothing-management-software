# Design Studio: employee and customer workflow

The studio is a local-only 2D garment concept tool. It does not generate cutting patterns or derive fit from measurements. All templates are built-in SVG; no image generation service, external font/image fetch or paid API is required.

## Controls

- **Garment:** Shirt, Kurta, Trousers, Blazer, Suit, Blank canvas. Collar, sleeve, chest pocket and button options alter the template. A garment switch clears added objects on both sides after confirmation and is undoable.
- **Fabric:** 12 presets, custom colour, solid/pinstripe/check/dot pattern. Colours can target the entire garment or separate body/sleeve/cuff/collar/lapel/yoke/pocket/trouser/waistband sections where available. Whole-garment recolouring resets contrast sections. Added objects keep their independent colours.
- **Elements:** patch/flap/welt pockets, point/mandarin collars, cuffs, individual buttons/button rows, stitching, rectangles, ellipses, triangles, lines, arrows, text and instruction cards. Adding a replacement front collar/pocket/button row disables its built-in counterpart.
- **Tools:** select/move, pressure-sensitive pen, whole-object eraser, fill, shapes, lines/arrows and text. Pen stays active after drawing; placed shapes/text return to selection. Turn finger drawing off to restrict pen/eraser input to a stylus/mouse (not a hardware palm-rejection guarantee).
- **Selection:** drag to move, corner handle to resize, round handle to rotate. Hold Shift to snap rotation to 15°. Properties expose position, dimensions, angle, fill/outline, weight, opacity, flip, forward/backward, lock, duplicate and delete. These dimensions are sketch coordinates, not physical measurements.
- **Layers:** select, hide/show and lock/unlock the current view’s added details. Hidden objects do not appear in customer preview/export. Locked objects cannot be moved, recoloured or erased until unlocked; duplicating creates an unlocked copy.
- **View:** front/back object lists are separate. Fabric/template settings and tailoring notes apply to the garment. Fit/zoom, alignment grid and expanded workspace help with detailed placement. On smaller screens open **Edit detail** for the property sheet; the mobile library can collapse to leave more canvas space.
- **Keyboard:** Ctrl/Cmd+Z undo; Ctrl/Cmd+Shift+Z redo; Ctrl/Cmd+D duplicate selected detail; Delete/Backspace delete; arrow keys nudge 1 px (Shift: 10 px); Escape clear selection/exit expanded view. Text entry and dialogs do not trigger canvas shortcuts; shortcuts are inactive on other app pages. Escape leaves customer preview.

## Presentation and handoff

**Customer preview** removes selection handles, grid and tools. Choose front, back or both. The PNG export uses a self-contained SVG rasterized at 2×, white background, title, tailoring notes and disclaimers. Notes expand the sheet height instead of being silently clipped. Text elements fit within their own box: resize the box if a long annotation is cut off.

**Send to tailor** makes a PNG and opens the existing sharing dialog. Optionally choose a verified measurement record and a saved tailor. The message includes the design title, garment, base-fabric colour/pattern and tailoring instructions; contrast colours and annotations are visible on the attached image. Native/Web Share recipient selection remains controlled by the OS. Where combined image-and-text share is unsupported, download the image and use the separate WhatsApp message action. The app cannot confirm delivery.

## Persistence, privacy and limits

Designs are session-only. Internal navigation preserves the open design; closing, refreshing, signing out or switching workspace may discard it. Browser unload warnings are best-effort and cannot guarantee mobile OS process survival. Export **Save design** and reopen it from the Save / Open menu to continue later. PNGs are for presentation, not editable imports. Import replacement is confirmed and undoable.

No design or bill image goes to Firestore/cloud storage. Design/image downloads and copies kept by WhatsApp/other receiving apps are user-managed and outside automatic app cleanup. Do not include unnecessary customer PII in sketches or exports. Normal shop-record/spreadsheet and bill backups do not include studio designs.

Limits: 200 added objects per design, 3,000 points per freehand stroke, 60 undo snapshots, title 80 characters, instructions 2,000 characters, text 500 characters per object, editable-file import 5 MB. Import validates version, shape kinds, colours, finite bounded geometry and unique IDs; external assets/scripts are not supported. Long dense drawings may still be expensive on older tablets—split complex designs into separate local files.

## Design references

- [Tailornova garment exploration](https://tailornova.com/explore): garment choices and instant fabric/style previews informed the garment-first workflow. This app does **not** reproduce Tailornova’s pattern-drafting or 3D functionality.
- [Techpacker sketch comments](https://techpacker.com/blog/tech-packs/fashion-sketch-tag-comments/): technical flat sketches and visible construction instructions informed the front/back presentation and instruction cards. No paid API or service is integrated.

## Validation boundaries

Automated model/export tests cover history, transforms, view isolation, local design files validation and safe SVG presentation. Browser tests cover editing, touch gestures/cancellation, mobile property sheets, PNG pixel output, notes sharing and existing customer/order/backup/offline workflows. Actual Android stylus pressure, palm rejection, WhatsApp delivery and device-specific share behavior still need physical-device testing; no APK build or Firebase deployment is implied by these checks.
