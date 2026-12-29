"use client";

import { forwardRef, useEffect, useId, useState, type ComponentPropsWithoutRef } from "react";
import { Eye, EyeOff } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import styles from "./PasswordField.module.css";

type Props = Omit<ComponentPropsWithoutRef<"input">, "id" | "type" | "lang"> & {
  label: string;
  lang: Lang;
  autoComplete: "current-password" | "new-password";
  submitting?: boolean;
};

// Keep the same input and ref for autofill and the installed Mac login fields.
const PasswordField = forwardRef<HTMLInputElement, Props>(function PasswordField(
  { label, lang, className, submitting, ...input }, ref
) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const locked = Boolean(input.disabled || submitting);
  const visible = revealed && !locked;
  const Icon = visible ? EyeOff : Eye;

  function toggleVisibility() {
    const field = document.getElementById(id);
    if (field instanceof HTMLInputElement && document.activeElement === field) {
      // Some browsers reset the caret after the input type changes.
      const { selectionStart, selectionEnd, selectionDirection } = field;
      requestAnimationFrame(() => {
        if (document.activeElement === field && field.selectionStart === 0 && field.selectionEnd === 0) {
          field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
        }
      });
    }
    setRevealed(value => !value);
  }

  useEffect(() => {
    if (!revealed) return;
    if (locked) {
      setRevealed(false);
      return;
    }
    const hide = () => setRevealed(false);
    const onVisibilityChange = () => { if (document.hidden) hide(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", hide);
    };
  }, [revealed, locked]);

  return (
    <div className={className}>
      <label id={id + "-label"} htmlFor={id} className={styles.label}>{label}</label>
      <div className={styles.field}>
        <input {...input} id={id} ref={ref} className="input-field" type={visible ? "text" : "password"}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button
          type="button"
          className={styles.toggle}
          aria-controls={id}
          aria-describedby={id + "-label"}
          aria-label={t(visible ? "auth_hide_password" : "auth_show_password", lang)}
          disabled={locked}
          onPointerDown={e => e.preventDefault()}
          onClick={toggleVisibility}
        >
          <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
});

export default PasswordField;
