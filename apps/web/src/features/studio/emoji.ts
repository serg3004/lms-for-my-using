const list = (signs: string) => signs.split(' ');

export const emojiGroups = [
  { key: 'faces', signs: list('😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😎 🤩 🥳 😏 🤔 🤨 😐 😴 😮 😲 😳 🥺 😢 😭 😤 😡 🤯 😱 🤗 🙄 😬 🤓 🥹') },
  { key: 'gestures', signs: list('👍 👎 👏 🙌 🙏 💪 👌 ✌️ 🤞 👋 🤝 ☝️ 👉 👈 ✍️ 💡 🔥 ✨ ⭐ 🌟 💯 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 👀 🧠') },
  { key: 'work', signs: list('✅ ❌ ⚠️ ❗ ❓ 📌 📎 📝 📚 📖 🎓 🏆 🥇 🎯 🚀 ⏰ 📅 🔒 🔑 🛠️ ⚙️ 🧰 📦 🧪 🔍 💼 📊 📈 📉 📞 📸 🧹') },
  { key: 'world', signs: list('☕ 🍕 🍎 🍪 🎂 🌱 🌳 🌸 ☀️ 🌙 ⚡ 🌈 ❄️ 🔔 🎵 🎁 🎉 🎊 🏠 🚗 ✈️ 🌍 🐱 🐶 🦄 🍀') },
];

export type FieldPlace = { field: HTMLElement; start: number; end: number; range: Range | null };

const textTypes = new Set(['text', 'search', 'url', '']);

/** Where the cursor stands in a text field of the page; null for anything else and for the fields of a window. */
export function fieldPlace(target: EventTarget | null): FieldPlace | null {
  if (!(target instanceof HTMLElement) || target.closest('dialog')) return null;
  if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && textTypes.has(target.getAttribute('type') ?? ''))) {
    if (target.readOnly || target.disabled) return null;
    return { field: target, start: target.selectionStart ?? target.value.length, end: target.selectionEnd ?? target.value.length, range: null };
  }
  if (!target.isContentEditable) return null;
  const selection = window.getSelection();
  const range = selection?.rangeCount && target.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
  return { field: target, start: 0, end: 0, range };
}

/** Types the text at the remembered place, so that the editor behind the field hears it as typing. */
export function insertText({ field, start, end, range }: FieldPlace, text: string) {
  field.focus();
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    const next = field.value.slice(0, start) + text + field.value.slice(end);
    if (field.maxLength >= 0 && next.length > field.maxLength) return;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, next);
    field.setSelectionRange(start + text.length, start + text.length);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  if (range) {
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  document.execCommand('insertText', false, text);
}
