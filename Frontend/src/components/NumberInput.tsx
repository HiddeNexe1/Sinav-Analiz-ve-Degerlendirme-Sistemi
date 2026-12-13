import React, { useState, useEffect, useRef } from 'react';

interface NumberInputProps {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  allowNegative?: boolean;
  style?: React.CSSProperties;
  disabled?: boolean;
  placeholder?: string;
}

export const NumberInput: React.FC<NumberInputProps> = ({
  value,
  onChange,
  min,
  max,
  allowNegative = false,
  style,
  disabled,
  placeholder
}) => {
  const [text, setText] = useState<string>(String(value ?? ''));
  const isFocused = useRef(false);

  useEffect(() => {
    if (!isFocused.current) {
      setText(value === undefined || value === null || Number.isNaN(value) ? '' : String(value));
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;

    if (raw === '') {
      setText('');
      return;
    }

    const regex = allowNegative ? /^-?\d*$/ : /^\d*$/;
    if (!regex.test(raw)) return;

    setText(raw);

    if (raw !== '-') {
      const parsed = parseInt(raw, 10);
      if (!Number.isNaN(parsed)) {
        onChange(parsed);
      }
    }
  };

  const handleBlur = () => {
    isFocused.current = false;
    let parsed = parseInt(text, 10);

    if (Number.isNaN(parsed)) {
      parsed = min !== undefined && min > 0 ? min : 0;
    }
    if (min !== undefined && parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;

    setText(String(parsed));
    onChange(parsed);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      style={style}
      onFocus={e => {
        isFocused.current = true;
        e.target.select();
      }}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};
