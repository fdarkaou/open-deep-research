import React, { memo } from 'react';
import Link from 'next/link';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const markdownComponents: Components = {
  pre: ({ children, ...props }) => (
    <pre
      {...props}
      className="
        relative
        text-sm
        w-full
        overflow-x-auto
        bg-background/50
        border-[0.5px] border-border/40
        p-4
        rounded-lg
        shadow-[0_1px_3px_0_rgb(0,0,0,0.02)]
        backdrop-blur-[2px]
        my-4
      "
    >
      {children}
    </pre>
  ),

  code: ({ className, children, ...props }) => {
    const match = /language-(\w+)/.exec(className || '');
    if (match) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }

    return (
      <code
        className="
          text-sm
          bg-background/50
          border-[0.5px] border-border/40
          py-0.5 px-1.5
          rounded-md
          font-mono
        "
        {...props}
      >
        {children}
      </code>
    );
  },

  h1: ({ children, ...props }) => (
    <h1
      className="
        text-2xl
        font-semibold
        text-foreground
        mb-4
        pb-2
        border-b
        border-border/40
      "
      {...props}
    >
      {children}
    </h1>
  ),

  h2: ({ children, ...props }) => (
    <h2
      className="
        text-xl
        font-medium
        text-foreground
        mt-8
        mb-4
      "
      {...props}
    >
      {children}
    </h2>
  ),

  h3: ({ children, ...props }) => (
    <h3
      className="
        text-lg
        font-medium
        text-foreground
        mt-6
        mb-3
      "
      {...props}
    >
      {children}
    </h3>
  ),

  p: ({ children, ...props }) => (
    <p
      className="
        text-sm
        text-foreground/90
        leading-relaxed
        mb-4
      "
      {...props}
    >
      {children}
    </p>
  ),

  ul: ({ children, ...props }) => (
    <ul
      className="
        text-sm
        list-disc
        list-outside
        ml-4
        space-y-2
        mb-4
        text-foreground/90
      "
      {...props}
    >
      {children}
    </ul>
  ),

  ol: ({ children, ...props }) => (
    <ol
      className="
        text-sm
        list-decimal
        list-outside
        ml-4
        space-y-2
        mb-4
        text-foreground/90
      "
      {...props}
    >
      {children}
    </ol>
  ),

  li: ({ children, ...props }) => (
    <li
      className="
        text-sm
        leading-relaxed
        pl-1
      "
      {...props}
    >
      {children}
    </li>
  ),

  table: ({ children, ...props }) => (
    <div className="w-full overflow-x-auto mb-4">
      <table
        className="
          min-w-full
          border-collapse
          text-sm
          my-4
        "
        {...props}
      >
        {children}
      </table>
    </div>
  ),

  th: ({ children, ...props }) => (
    <th
      className="
        text-sm
        border-b
        border-border/40
        bg-background/50
        p-3
        text-left
        font-medium
        text-foreground/90
      "
      {...props}
    >
      {children}
    </th>
  ),

  td: ({ children, ...props }) => (
    <td
      className="
        text-sm
        border-b
        border-border/40
        p-3
        text-foreground/90
      "
      {...props}
    >
      {children}
    </td>
  ),

  blockquote: ({ children, ...props }) => (
    <blockquote
      className="
        text-sm
        border-l-2
        border-primary/30
        pl-4
        italic
        text-foreground/80
        my-4
      "
      {...props}
    >
      {children}
    </blockquote>
  ),

  a: ({ href, children, ...props }) => {
    if (!href) {
      return <span>{children}</span>;
    }

    const linkClassName = `
      text-primary
      hover:text-primary/80
      underline
      decoration-primary/30
      hover:decoration-primary/50
      transition-colors
      duration-200
    `;

    if (href.startsWith('/')) {
      return (
        <Link href={href} className={linkClassName} {...props}>
          {children}
        </Link>
      );
    }

    return (
      <a
        href={href}
        className={linkClassName}
        target="_blank"
        rel="noopener noreferrer"
        {...props}
      >
        {children}
      </a>
    );
  },

  strong: ({ children, ...props }) => (
    <strong className="font-medium text-foreground/90" {...props}>
      {children}
    </strong>
  ),
};

const NonMemoizedMarkdown = ({ children }: { children: string }) => {
  return (
    <div className="p-6 prose prose-zinc dark:prose-invert max-w-none text-sm">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {children}
      </ReactMarkdown>
    </div>
  );
};

export const Markdown = memo(
  NonMemoizedMarkdown,
  (prevProps, nextProps) => prevProps.children === nextProps.children,
);
