"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import {
  Bold, Code, Image as ImageIcon, Italic, Link2, List, ListChecks, ListOrdered, Minus, Quote, Redo2, SquareCode, Strikethrough, Underline, Undo2,
} from "lucide-react";

// Jira-style description editor. Shows formatting while typing and saves Markdown.
// Pictures (toolbar, paste or drop) are shrunk in the browser, uploaded, then linked in the text.

const MAX_SIDE = 1600;
// Card covers on the board are small, so they get their own copy.
const SMALL_SIDE = 480;
const STYLES = [["0", "Normal text"], ["1", "Heading 1"], ["2", "Heading 2"], ["3", "Heading 3"], ["4", "Heading 4"], ["5", "Heading 5"], ["6", "Heading 6"]] as const;

// Shrinks big photos so descriptions load quickly. GIFs keep their animation.
async function shrink(file: File): Promise<{ dataUrl: string; smallUrl: string }> {
  const original = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Unable to read that picture."));
    reader.readAsDataURL(file);
  });
  const picture = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new window.Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("That file is not a picture."));
    element.src = original;
  });
  const smallUrl = smallCopy(picture);
  if (file.type === "image/gif") return { dataUrl: original, smallUrl };
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return { dataUrl: canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.85), smallUrl };
}

// At most 480px wide and never taller than wide: covers only show the middle. Transparent parts become white.
function smallCopy(picture: HTMLImageElement) {
  const side = Math.min(picture.height, picture.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.min(SMALL_SIDE, picture.width));
  canvas.height = Math.max(1, Math.round(canvas.width * side / picture.width));
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, (picture.height - side) / 2, picture.width, side, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

async function upload(file: File) {
  const response = await fetch("/api/production/images", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(await shrink(file)),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Unable to add the picture.");
  return String(result.url);
}

export function RichTextEditor({ value, onChange, onUploading, placeholder, disabled = false }: {
  value: string;
  onChange: (markdown: string) => void;
  // Told when pictures start and finish uploading: one is only in the text once it has finished.
  onUploading?: (uploading: boolean) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const reportUploading = useEffectEvent((on: boolean) => onUploading?.(on));
  const isUploading = uploading > 0;
  useEffect(() => {
    if (!isUploading) return;
    reportUploading(true);
    return () => reportUploading(false);
  }, [isUploading]);

  async function addPictures(editor: Editor, files: File[], at?: number) {
    const pictures = files.filter(file => file.type.startsWith("image/"));
    if (!pictures.length) return false;
    setError("");
    setUploading(count => count + pictures.length);
    for (const file of pictures) {
      try {
        const src = await upload(file);
        const chain = editor.chain().focus();
        (at === undefined ? chain : chain.setTextSelection(at)).setImage({ src, alt: file.name.replace(/\.[^.]+$/, "") }).run();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Unable to add the picture.");
      } finally {
        setUploading(count => count - 1);
      }
    }
    return true;
  }

  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, link: { openOnClick: false, autolink: true, defaultProtocol: "https" } }),
      Image.configure({ allowBase64: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: { class: "rich-text min-h-36 px-4 py-3 outline-none", "aria-label": "Description", "aria-multiline": "true", role: "textbox" },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])];
        if (!editor || !files.some(file => file.type.startsWith("image/"))) return false;
        void addPictures(editor, files);
        return true;
      },
      handleDrop: (view, event) => {
        const files = [...(event.dataTransfer?.files ?? [])];
        if (!editor || !files.some(file => file.type.startsWith("image/"))) return false;
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void addPictures(editor, files, at);
        return true;
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getMarkdown()),
  });

  // Which buttons are on, read without re-rendering on every keystroke.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => current ? {
      level: ([1, 2, 3, 4, 5, 6] as const).find(level => current.isActive("heading", { level })) ?? 0,
      bold: current.isActive("bold"), italic: current.isActive("italic"), underline: current.isActive("underline"),
      strike: current.isActive("strike"), code: current.isActive("code"), link: current.isActive("link"),
      bullet: current.isActive("bulletList"), ordered: current.isActive("orderedList"), task: current.isActive("taskList"),
      quote: current.isActive("blockquote"), codeBlock: current.isActive("codeBlock"),
      undo: current.can().undo(), redo: current.can().redo(),
    } : null,
  });

  function setLink() {
    if (!editor) return;
    const current = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link address (leave empty to remove the link)", current ?? "https://");
    if (url === null) return;
    if (!url.trim() || url.trim() === "https://") { editor.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    if (editor.state.selection.empty && !current) editor.chain().focus().insertContent({ type: "text", text: url.trim(), marks: [{ type: "link", attrs: { href: url.trim() } }] }).run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  }

  const button = (label: string, on: boolean | undefined, run: () => void, icon: React.ReactNode, enabled = true) =>
    <button type="button" title={label} aria-label={label} aria-pressed={on} disabled={disabled || !editor || !enabled}
      onMouseDown={event => event.preventDefault()} onClick={run}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition disabled:opacity-30 ${on ? "bg-brand-tint text-brand-strong" : "text-slate-600 hover:bg-slate-100"}`}>{icon}</button>;
  const divider = <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" />;

  return <div className={`overflow-hidden rounded-xl border bg-white transition focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15 ${disabled ? "border-slate-100 opacity-70" : "border-slate-200"}`}>
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b border-slate-100 bg-slate-50/70 px-1.5 py-1">
      <select aria-label="Text style" disabled={disabled || !editor} value={String(state?.level ?? 0)}
        onChange={event => {
          if (!editor) return;
          const level = Number(event.target.value) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
          if (level) editor.chain().focus().setHeading({ level }).run(); else editor.chain().focus().setParagraph().run();
        }}
        className="h-8 rounded-md border-0 bg-transparent pl-2 pr-7 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus:ring-2 focus:ring-brand/20">
        {STYLES.map(([level, label]) => <option key={level} value={level}>{label}</option>)}
      </select>
      {divider}
      {button("Bold (Ctrl+B)", state?.bold, () => editor?.chain().focus().toggleBold().run(), <Bold size={15} />)}
      {button("Italic (Ctrl+I)", state?.italic, () => editor?.chain().focus().toggleItalic().run(), <Italic size={15} />)}
      {button("Underline (Ctrl+U)", state?.underline, () => editor?.chain().focus().toggleUnderline().run(), <Underline size={15} />)}
      {button("Strikethrough", state?.strike, () => editor?.chain().focus().toggleStrike().run(), <Strikethrough size={15} />)}
      {button("Inline code", state?.code, () => editor?.chain().focus().toggleCode().run(), <Code size={15} />)}
      {divider}
      {button("Bullet list", state?.bullet, () => editor?.chain().focus().toggleBulletList().run(), <List size={16} />)}
      {button("Numbered list", state?.ordered, () => editor?.chain().focus().toggleOrderedList().run(), <ListOrdered size={16} />)}
      {button("Checklist", state?.task, () => editor?.chain().focus().toggleTaskList().run(), <ListChecks size={16} />)}
      {divider}
      {button("Quote", state?.quote, () => editor?.chain().focus().toggleBlockquote().run(), <Quote size={15} />)}
      {button("Code block", state?.codeBlock, () => editor?.chain().focus().toggleCodeBlock().run(), <SquareCode size={15} />)}
      {button("Divider line", false, () => editor?.chain().focus().setHorizontalRule().run(), <Minus size={16} />)}
      {button("Link", state?.link, setLink, <Link2 size={15} />)}
      {button("Add picture", false, () => fileInput.current?.click(), <ImageIcon size={15} />)}
      {divider}
      {button("Undo (Ctrl+Z)", false, () => editor?.chain().focus().undo().run(), <Undo2 size={15} />, state?.undo)}
      {button("Redo (Ctrl+Y)", false, () => editor?.chain().focus().redo().run(), <Redo2 size={15} />, state?.redo)}
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden
        onChange={event => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (editor) void addPictures(editor, files); }} />
    </div>
    <EditorContent editor={editor} className="max-h-[50vh] overflow-y-auto text-sm text-slate-800" />
    {(uploading > 0 || error) && <p role={error ? "alert" : "status"} className={`border-t border-slate-100 px-4 py-1.5 text-xs ${error ? "text-red-700" : "text-slate-500"}`}>
      {error || `Adding ${uploading === 1 ? "picture" : uploading + " pictures"}…`}</p>}
  </div>;
}

// Plain-text preview of a Markdown description, for card faces.
// The description shown as formatted text (headings, lists, pictures, links), without editing.
export function RichTextView({ value }: { value: string }) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, link: { openOnClick: true, autolink: true, defaultProtocol: "https", HTMLAttributes: { target: "_blank", rel: "noopener noreferrer" } } }),
      Image.configure({ allowBase64: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Markdown,
    ],
    content: value,
    contentType: "markdown",
    editorProps: { attributes: { class: "rich-text outline-none" } },
  }, [value]);
  return <EditorContent editor={editor} className="break-words text-sm text-slate-800" />;
}

// The description as HTML for printing. The editor only outputs what its extensions allow, so it is safe to insert.
export function markdownToHtml(markdown: string) {
  if (!markdown.trim()) return "";
  const editor = new Editor({
    element: null,
    extensions: [StarterKit, Image.configure({ allowBase64: false }), TaskList, TaskItem.configure({ nested: true }), Markdown],
    content: markdown,
    contentType: "markdown",
  });
  const html = editor.getHTML();
  editor.destroy();
  return html;
}

export function markdownPreview(markdown: string) {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<\/?u>/g, "")
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+\.\s+)/gm, "")
    .replace(/^\s*(```.*|---+|\*\*\*+)\s*$/gm, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_]/g, "$1$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
export const pictureCount = (markdown: string) => (markdown.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
// The first picture in a description, used as the card's cover.
export const firstPicture = (markdown: string) => /!\[[^\]]*\]\(([^)\s]+)/.exec(markdown)?.[1];
// The small copy of an uploaded picture; pictures from elsewhere stay as they are.
export const smallPicture = (url: string) => /^\/api\/production\/images\/[\w-]+$/.test(url) ? url + "?small=1" : url;
