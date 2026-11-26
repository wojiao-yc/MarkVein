export const copyText = async (text) => {
  const value = String(text || "");
  if (!value) {
    return false;
  }

  try {
    if (window.desktopPty?.clipboardWriteText) {
      await window.desktopPty.clipboardWriteText(value);
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      const ta = document.createElement("textarea");
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(ta);
      if (!copied) return false;
    }
    return true;
  } catch {
    return false;
  }
};
