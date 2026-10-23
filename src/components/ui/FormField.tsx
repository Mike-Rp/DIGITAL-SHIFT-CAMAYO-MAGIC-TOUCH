import type { InputHTMLAttributes } from 'react'

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }

export function FormField({ label, hint, id, ...props }: Props) {
  const fieldId = id ?? props.name
  return <div className="field"><label htmlFor={fieldId}>{label}</label><input id={fieldId} {...props} />{hint && <p className="field-hint">{hint}</p>}</div>
}
