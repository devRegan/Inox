"use client";

import React, { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface CodeBlockProps {
  language: string;
  value: string;
}

function highlightSyntax(code: string): React.ReactNode {
  // Simple, clean tokenizer for prominent languages matching Design.html colors
  const lines = code.split("\n");

  return lines.map((line, lineIdx) => {
    // If it's a comment
    const trimmed = line.trim();
    if (trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith("--")) {
      return (
        <div key={lineIdx}>
          <span className="text-tertiary">{line}</span>
        </div>
      );
    }

    // Line tokenization for keywords and identifiers
    const words = line.split(/(\s+|[(),.:;={}\[\]'"])/);
    const keywords = new Set([
      "import", "from", "as", "class", "def", "async", "await", "return", "if",
      "else", "elif", "for", "while", "in", "try", "except", "finally", "with",
      "const", "let", "var", "function", "export", "default", "type", "interface",
      "SELECT", "FROM", "WHERE", "JOIN", "INSERT", "UPDATE", "DELETE", "CREATE", "TABLE"
    ]);

    const renderedWords = words.map((w, wIdx) => {
      if (keywords.has(w)) {
        return (
          <span key={wIdx} className="text-outline">
            {w}
          </span>
        );
      }
      if (w.startsWith("@")) {
        return (
          <span key={wIdx} className="text-primary font-medium">
            {w}
          </span>
        );
      }
      if (w === "True" || w === "False" || w === "None" || w === "true" || w === "false" || w === "null") {
        return (
          <span key={wIdx} className="text-secondary font-medium">
            {w}
          </span>
        );
      }
      return <span key={wIdx}>{w}</span>;
    });

    return (
      <div key={lineIdx}>
        {renderedWords.length > 0 ? renderedWords : " "}
      </div>
    );
  });
}

function CodeBlock({ language, value }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getFileName = () => {
    const lang = (language || "").toLowerCase();
    if (lang.includes("py")) return "rate_limiter.py";
    if (lang.includes("ts") || lang.includes("tsx")) return "component.tsx";
    if (lang.includes("js") || lang.includes("jsx")) return "index.js";
    if (lang.includes("sql")) return "query.sql";
    if (lang.includes("json")) return "data.json";
    if (lang.includes("bash") || lang.includes("sh")) return "script.sh";
    return lang ? `snippet.${lang}` : "snippet.txt";
  };

  const getLangBadge = () => {
    const lang = (language || "").toLowerCase();
    if (lang.includes("py")) return "Python 3.11+";
    if (lang.includes("ts")) return "TypeScript";
    if (lang.includes("sql")) return "PostgreSQL";
    if (lang.includes("bash") || lang.includes("sh")) return "Shell";
    return language ? language.toUpperCase() : "CODE";
  };

  return (
    <div className="w-full bg-surface-container-lowest overflow-hidden shadow-lg flex flex-col rounded-md border border-white/5 my-4">
      {/* Code Block Header from Design.html */}
      <div className="bg-surface-container-low px-space-md py-2.5 flex items-center justify-between border-b border-white/5">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-surface-container-highest"></span>
          <span className="font-label-mono text-label-mono text-on-surface font-medium">
            {getFileName()}
          </span>
          <span className="font-label-mono text-[10px] text-outline px-1.5 py-0.5 rounded bg-surface-container">
            {getLangBadge()}
          </span>
        </div>
        <div className="flex items-center gap-space-xs">
          <button
            onClick={handleCopy}
            className="flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface text-label-sm font-label-sm transition-all cursor-pointer"
            title="Copy code"
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">
              {copied ? "check" : "content_copy"}
            </span>
            <span>{copied ? "Copied!" : "Copy"}</span>
          </button>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1 px-2.5 py-1 rounded-DEFAULT bg-surface-container hover:bg-surface-container-high text-secondary text-label-sm font-label-sm transition-all cursor-pointer"
            title="Run snippet"
          >
            <span className="material-symbols-outlined !text-white bg-transparent text-[14px]">play_arrow</span>
            <span>Run</span>
          </button>
        </div>
      </div>

      {/* Code Snippet from Design.html */}
      <pre className="p-space-md overflow-x-auto font-code-block text-code-block leading-relaxed bg-surface-container-lowest text-on-surface-variant select-all">
        <code>{highlightSyntax(value)}</code>
      </pre>
    </div>
  );
}

function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="w-full text-on-surface font-body-lg text-body-lg leading-relaxed space-y-3">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const isInline = !match && !String(children).includes("\n");

            if (isInline) {
              return (
                <code
                  className="font-code-inline text-code-inline text-primary bg-surface-container px-1.5 py-0.5 rounded font-mono text-[13px]"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            return (
              <CodeBlock
                language={match ? match[1] : ""}
                value={String(children).replace(/\n$/, "")}
              />
            );
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:text-primary-fixed-dim underline underline-offset-4 font-medium transition-colors"
              >
                {children}
                <span className="material-symbols-outlined !text-white bg-transparent text-[13px] opacity-70">
                  open_in_new
                </span>
              </a>
            );
          },
          h1({ children }) {
            return (
              <h1 className="font-headline-lg text-headline-lg font-semibold text-on-surface mt-6 mb-3">
                {children}
              </h1>
            );
          },
          h2({ children }) {
            return (
              <h2 className="font-headline-md text-headline-md font-semibold text-on-surface mt-5 mb-2.5">
                {children}
              </h2>
            );
          },
          h3({ children }) {
            return (
              <h3 className="font-headline-md text-base font-semibold text-on-surface mt-4 mb-2">
                {children}
              </h3>
            );
          },
          h4({ children }) {
            return (
              <h4 className="font-headline-md text-headline-md text-on-surface font-semibold mt-space-sm flex items-center gap-2">
                <span className="material-symbols-outlined !text-white bg-transparent">speed</span>
                {children}
              </h4>
            );
          },
          ul({ children }) {
            return (
              <ul className="list-disc pl-5 space-y-1.5 my-2 text-on-surface-variant font-body-md text-body-md">
                {children}
              </ul>
            );
          },
          ol({ children }) {
            return (
              <ol className="list-decimal pl-5 space-y-1.5 my-2 text-on-surface-variant font-body-md text-body-md">
                {children}
              </ol>
            );
          },
          li({ children }) {
            return <li className="text-on-surface-variant">{children}</li>;
          },
          blockquote({ children }) {
            return (
              <div className="bg-surface-container p-space-md flex gap-space-sm items-start shadow-sm rounded-md my-4 border border-white/5">
                <span className="material-symbols-outlined !text-white bg-transparent text-[22px] shrink-0 mt-0.5">
                  lightbulb
                </span>
                <div className="flex flex-col gap-1 text-on-surface font-body-sm text-body-sm">
                  {children}
                </div>
              </div>
            );
          },
          table({ children }) {
            return (
              <div className="w-full overflow-x-auto bg-surface-container shadow-sm rounded-md my-4 border border-white/5">
                <table className="w-full text-left font-body-sm text-body-sm">
                  {children}
                </table>
              </div>
            );
          },
          thead({ children }) {
            return (
              <thead className="bg-surface-container-high text-on-surface font-label-mono text-label-mono uppercase tracking-wider text-[11px]">
                {children}
              </thead>
            );
          },
          th({ children }) {
            return (
              <th className="px-space-md py-3 font-semibold text-on-surface border-b border-white/5">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="px-space-md py-3 text-on-surface-variant border-b border-white/5 hover:bg-surface-container-high/50 transition-colors">
                {children}
              </td>
            );
          },
          p({ children }) {
            return (
              <p className="mb-3 last:mb-0 leading-relaxed font-body-lg text-body-lg text-on-surface">
                {children}
              </p>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export default memo(MarkdownRenderer);
