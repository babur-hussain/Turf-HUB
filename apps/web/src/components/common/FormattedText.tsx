import React from 'react';

interface FormattedTextProps {
  text?: string | null;
  className?: string;
}

/**
 * FormattedText: parses markdown-style bold syntax (`**bold text**`)
 * and renders bold segments cleanly with high contrast in web apps.
 */
export function FormattedText({ text, className = '' }: FormattedTextProps) {
  if (!text) return null;

  // Split by markdown bold markers: **text**
  const parts = text.split(/(\*\*[^*]+\*\*)/g);

  return (
    <span className={className}>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          const inner = part.slice(2, -2);
          return (
            <strong key={index} className="font-bold text-foreground">
              {inner}
            </strong>
          );
        }
        return part;
      })}
    </span>
  );
}
