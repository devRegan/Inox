"use client";

import React, { memo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, ExternalLink, Terminal } from "lucide-react";

interface CodeBlockProps {
  language: string;
  value: string;
}

function highlightSyntax(code: string): React.ReactNode {
  const lines = code.split("\n");

  return lines.map((line, lineIdx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith("--")) {
      return (
        <div key={lineIdx}>
          <span className="text-slate-500 italic">{line}</span>
        </div>
      );
    }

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
          <span key={wIdx} className="text-indigo-400 dark:text-indigo-300 font-medium">
            {w}
          </span>
        );
      }
      if (w.startsWith("@")) {
        return (
          <span key={wIdx} className="text-emerald-400 dark:text-emerald-300 font-medium">
            {w}
          </span>
        );
      }
      if (w === "True" || w === "False" || w === "None" || w === "true" || w === "false" || w === "null") {
        return (
          <span key={wIdx} className="text-amber-400 dark:text-amber-300 font-medium">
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
    const firstLine = value.split("\n")[0].trim();
    const fileCommentMatch = /^(?:#|\/\/|--)\s*(?:filename:?\s*|file:?\s*)?([a-zA-Z0-9_\-./]+\.[a-zA-Z0-9]+)$/i.exec(firstLine);
    if (fileCommentMatch) {
      return fileCommentMatch[1];
    }
    if (lang.includes("py")) return "script.py";
    if (lang.includes("ts") || lang.includes("tsx")) return "component.tsx";
    if (lang.includes("js") || lang.includes("jsx")) return "index.js";
    if (lang.includes("sql")) return "query.sql";
    if (lang.includes("json")) return "data.json";
    if (lang.includes("bash") || lang.includes("sh")) return "terminal.sh";
    if (lang.includes("html")) return "index.html";
    if (lang.includes("css")) return "styles.css";
    return lang ? `snippet.${lang}` : "snippet.txt";
  };

  const getLangBadge = () => {
    const lang = (language || "").toLowerCase();
    if (lang.includes("py")) return "Python";
    if (lang.includes("ts")) return "TypeScript";
    if (lang.includes("sql")) return "SQL";
    if (lang.includes("bash") || lang.includes("sh")) return "Shell";
    return language ? language.toUpperCase() : "CODE";
  };

  return (
    <div className="w-full my-4 overflow-hidden rounded-xl border border-white/10 dark:border-white/10 dark:bg-[#0c0e14] bg-slate-900 text-slate-100 shadow-xl">
      {/* Title Bar */}
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 bg-white/[0.04]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 mr-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" />
          </div>
          <Terminal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="font-mono text-xs font-medium text-slate-300 truncate">
            {getFileName()}
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-400">
            {getLangBadge()}
          </span>
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 text-xs text-slate-300 hover:text-white transition-all cursor-pointer active:scale-95"
          title="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400 font-medium">Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Code Area */}
      <pre className="p-4 overflow-x-auto font-mono text-[13px] leading-relaxed select-all">
        <code>{highlightSyntax(value)}</code>
      </pre>
    </div>
  );
}

function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="w-full space-y-3 leading-relaxed text-[14.5px]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const isInline = !match && !String(children).includes("\n");

            if (isInline) {
              return (
                <code
                  className="font-mono text-[13px] px-1.5 py-0.5 rounded-md bg-indigo-500/10 text-indigo-400 dark:text-indigo-300 border border-indigo-500/20 font-medium"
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
                className="inline-flex items-center gap-1 text-primary hover:text-indigo-400 underline underline-offset-4 font-medium transition-colors"
              >
                {children}
                <ExternalLink className="w-3 h-3 opacity-75 inline shrink-0" />
              </a>
            );
          },
          h1({ children }) {
            return (
              <h1 className="text-xl sm:text-2xl font-bold text-on-surface mt-6 mb-3 tracking-tight">
                {children}
              </h1>
            );
          },
          h2({ children }) {
            return (
              <h2 className="text-lg sm:text-xl font-semibold text-on-surface mt-5 mb-2.5 tracking-tight border-b border-outline pb-1.5">
                {children}
              </h2>
            );
          },
          h3({ children }) {
            return (
              <h3 className="text-base sm:text-lg font-semibold text-on-surface mt-4 mb-2">
                {children}
              </h3>
            );
          },
          h4({ children }) {
            return (
              <h4 className="text-sm sm:text-base font-semibold text-on-surface mt-3 mb-1.5">
                {children}
              </h4>
            );
          },
          ul({ children }) {
            return (
              <ul className="list-disc pl-5 space-y-1 my-2.5 text-on-surface/90">
                {children}
              </ul>
            );
          },
          ol({ children }) {
            return (
              <ol className="list-decimal pl-5 space-y-1 my-2.5 text-on-surface/90">
                {children}
              </ol>
            );
          },
          li({ children }) {
            return <li className="pl-1 leading-relaxed">{children}</li>;
          },
          blockquote({ children }) {
            return (
              <div className="my-4 rounded-xl border-l-4 border-primary bg-primary/5 p-4 text-on-surface/90 shadow-sm">
                <div className="flex flex-col gap-1 italic">
                  {children}
                </div>
              </div>
            );
          },
          table({ children }) {
            return (
              <div className="w-full my-4 overflow-x-auto rounded-xl border border-outline bg-surface-container/60 shadow-sm">
                <table className="w-full text-left text-xs sm:text-sm border-collapse">
                  {children}
                </table>
              </div>
            );
          },
          thead({ children }) {
            return (
              <thead className="border-b border-outline bg-surface-container-high/60 text-on-surface font-semibold text-xs uppercase tracking-wider">
                {children}
              </thead>
            );
          },
          th({ children }) {
            return (
              <th className="px-4 py-3 font-semibold text-on-surface border-b border-outline">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="px-4 py-2.5 text-on-surface/85 border-b border-outline/50 hover:bg-white/[0.03] transition-colors">
                {children}
              </td>
            );
          },
          p({ children }) {
            return (
              <p className="mb-2.5 last:mb-0 leading-relaxed text-on-surface">
                {children}
              </p>
            );
          },
          hr() {
            return <hr className="my-6 border-t border-outline" />;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export default memo(MarkdownRenderer);
