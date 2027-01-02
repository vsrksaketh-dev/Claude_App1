// The notes editor's parts, bundled once into www/vendor/tiptap.js and loaded only when a page is opened (js/editor.js).
export { Editor, Node, Extension, InputRule, mergeAttributes } from '@tiptap/core';
export { default as StarterKit } from '@tiptap/starter-kit';
export { TaskList, TaskItem } from '@tiptap/extension-list';
export { Placeholder } from '@tiptap/extensions';
export { default as Highlight } from '@tiptap/extension-highlight';
export { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
export { Details, DetailsSummary, DetailsContent } from '@tiptap/extension-details';
