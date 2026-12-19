export default function InputField({
  name,
  type = "text",
  placeholder,
  value,
  onChange,
  id,
  disabled = false,
  readOnly = false,
  autoComplete,
  maxLength,
  inputMode,
  spellCheck,
  autoCorrect,
  autoCapitalize,
  className = "",
  "aria-readonly": ariaReadonly,
  "data-lpignore": dataLpIgnore,
  "data-1p-ignore": data1pIgnore,
  "data-form-type": dataFormType,
}) {
  return (
    <input
      id={id || name}
      name={name}
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
      disabled={disabled}
      readOnly={readOnly}
      autoComplete={autoComplete}
      maxLength={maxLength}
      inputMode={inputMode}
      spellCheck={spellCheck}
      autoCorrect={autoCorrect}
      autoCapitalize={autoCapitalize}
      aria-readonly={ariaReadonly}
      data-lpignore={dataLpIgnore}
      data-1p-ignore={data1pIgnore}
      data-form-type={dataFormType}
      className={["qc-field", className].filter(Boolean).join(" ")}
    />
  );
}
