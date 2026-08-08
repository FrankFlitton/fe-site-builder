import { load } from "cheerio";
import type { EditorCommand } from "@fe-site-builder/schema";
import { nodeByBuilderId } from "./builderIds";

function applyMoveCommand(html: string, command: Extract<EditorCommand, { type: "move" }>): string {
  if (!command.ids.length || new Set(command.ids).size !== command.ids.length) throw new Error("Select one or more unique elements to move.");
  if (command.ids.includes(command.targetId)) throw new Error("An element cannot be moved relative to itself.");
  const $ = load(html, { xmlMode: false });
  const target = nodeByBuilderId($, command.targetId);
  if (!target.length) throw new Error("Move target no longer exists.");
  const nodes = command.ids.map((id) => {
    const node = nodeByBuilderId($, id);
    if (!node.length) throw new Error(`Selected element ${id} no longer exists.`);
    if (node.find(target).length) throw new Error("An element cannot be moved into its own descendant.");
    return node;
  });
  const acceptsFlowChildren = target.attr("data-builder-dropzone") !== undefined || target.children("[data-builder-id]").length > 0;
  if (command.position === "inside" && !acceptsFlowChildren) throw new Error("Only flow containers accept nested content.");
  if (command.position === "after") {
    // jQuery's target.after(node) always inserts immediately after target;
    // advance an anchor so a multi-selection preserves its visual order.
    let anchor = target;
    for (const node of nodes) { anchor.after(node); anchor = node; }
  } else {
    for (const node of nodes) {
      if (command.position === "before") target.before(node);
      else target.append(node);
    }
  }
  return $.html();
}

function applyStyleChanges(html: string, ids: string[], changes: Array<[string, string]>): string {
  if (!ids.length) throw new Error("Select at least one element to style.");
  const $ = load(html, { xmlMode: false });
  for (const id of ids) {
    const node = nodeByBuilderId($, id);
    if (!node.length) throw new Error(`Selected element ${id} no longer exists.`);
    const existing = node.attr("style")?.trim().replace(/;?$/, ";");
    node.attr("style", `${existing ? `${existing} ` : ""}${changes.map(([property, value]) => `${property}: ${value};`).join(" ")}`);
  }
  return $.html();
}

function sanitizedInlineHtml(value: string): string {
  if (value.length > 20_000) throw new Error("Text edit is too large.");
  const $ = load(`<div id="editor-root">${value}</div>`, { xmlMode: false });
  const allowed = new Set(["B", "BR", "EM", "I", "STRONG"]);
  $("#editor-root *").each((_index, element) => {
    const node = $(element);
    if (!allowed.has(element.tagName.toUpperCase())) node.replaceWith(node.contents());
    else node.removeAttr("style").removeAttr("class").removeAttr("id").removeAttr("href").removeAttr("src");
  });
  return $("#editor-root").html() ?? "";
}

function applyHtmlChange(html: string, id: string, value: string): string {
  const $ = load(html, { xmlMode: false });
  const node = nodeByBuilderId($, id);
  if (!node.length) throw new Error("Selected element no longer exists.");
  if (node.is("img, picture, source")) throw new Error("Use the image editor for images.");
  node.html(sanitizedInlineHtml(value));
  return $.html();
}

function applyImageChange(html: string, id: string, src: string, alt?: string): string {
  const safeSource = /^\/assets\/[A-Za-z0-9][A-Za-z0-9._/-]*$/i.test(src)
    || (/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(src) && src.length <= 6_000_000);
  if (!safeSource) throw new Error("Images must be a local asset or a supported uploaded image.");
  const $ = load(html, { xmlMode: false });
  const node = nodeByBuilderId($, id);
  if (!node.length) throw new Error("Selected element no longer exists.");
  if (!node.is("img")) throw new Error("Select an image to replace it.");
  node.attr("src", src);
  if (alt !== undefined) node.attr("alt", alt.slice(0, 500));
  return $.html();
}

function assertFreeformTarget(html: string, id: string): void {
  const $ = load(html, { xmlMode: false });
  const node = nodeByBuilderId($, id);
  if (!node.length) throw new Error("Selected element no longer exists.");
  if (!node.parents("[data-builder-layout='freeform']").length) {
    throw new Error("Freeform positioning is only available inside a data-builder-layout=\"freeform\" container.");
  }
}

export function applyEditorCommandToHtml(html: string, command: EditorCommand): string {
  if (command.type === "move") return applyMoveCommand(html, command);
  if (command.type === "set-html") return applyHtmlChange(html, command.id, command.html);
  if (command.type === "set-image") return applyImageChange(html, command.id, command.src, command.alt);
  if (command.type === "set-freeform-position") assertFreeformTarget(html, command.id);
  const ids = command.type === "set-style" ? command.ids : [command.id];
  let changes: Array<[string, string]>;
  if (command.type === "set-style") {
    changes = [[command.property, command.value]];
  } else {
    changes = [[`--builder-${command.breakpoint}-x`, command.x], [`--builder-${command.breakpoint}-y`, command.y]];
    if (command.width) changes.push([`--builder-${command.breakpoint}-width`, command.width]);
    if (command.height) changes.push([`--builder-${command.breakpoint}-height`, command.height]);
  }
  if (changes.some(([property, value]) => !/^[A-Za-z][A-Za-z0-9-]*$|^--builder-[a-z-]+$/.test(property) || /[;{}<>]/.test(value))) throw new Error("Unsafe style edit.");
  return applyStyleChanges(html, ids, changes);
}
