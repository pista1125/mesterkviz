import { useLayoutEffect, useRef } from 'react';
import 'katex/dist/katex.min.css';
// @ts-ignore
import renderMathInElement from 'katex/dist/contrib/auto-render';

interface MathRendererProps {
    text: string;
    className?: string;
}

/**
 * Szöveg + $...$ képletek megjelenítése KaTeX-szel.
 * - useLayoutEffect: a képlet még a kirajzolás előtt elkészül (nincs üres / villanó állapot).
 * - translate="no": a böngésző automatikus fordítása ne írja át a képletet.
 */
export const MathRenderer = ({ text, className = '' }: MathRendererProps) => {
    const containerRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        el.innerHTML = text;
        try {
            renderMathInElement(el, {
                delimiters: [
                    { left: '$$', right: '$$', display: true },
                    { left: '\\(', right: '\\)', display: false },
                    { left: '$', right: '$', display: false },
                    { left: '\\[', right: '\\]', display: true },
                ],
                throwOnError: false,
            });
        } catch (err) {
            // Hibás képlet esetén inkább a nyers szöveg látsszon, mint hogy az egész oldal elszálljon
            console.warn('[MathRenderer] képlet hiba:', err);
            el.textContent = text;
        }
    }, [text]);

    return (
        <div ref={containerRef} className={`notranslate ${className}`.trim()} translate="no" />
    );
};
