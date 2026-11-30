'use client';

import { motion } from 'framer-motion';

import { Markdown } from './markdown';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

export type ProgressStep = {
  type: 'query' | 'research' | 'learning' | 'report';
  content: string;
  queries?: Array<{
    query: string;
    researchGoal: string;
  }>;
};

export function PreviewMessage({ message }: { message: ChatMessage }) {
  const formatFollowUpQuestions = (content: string) => {
    if (content.includes('follow-up questions')) {
      const [intro, ...questions] = content.split('\n').filter(Boolean);

      return `${intro}\n\n${questions
        .map(q => {
          if (/^\d+\./.test(q)) {
            return q.trim();
          }
          return q;
        })
        .join('\n\n')}`;
    }
    return content;
  };

  return (
    <motion.div
      className="w-full"
      initial={{ y: 5, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
    >
      <div
        className={`flex gap-4 ${
          message.role === 'user'
            ? 'bg-foreground/5 py-3 px-4 rounded-2xl text-sm w-fit ml-auto max-w-[85%] break-words whitespace-pre-wrap'
            : 'w-full'
        }`}
      >
        <div
          className={`flex-1 ${
            message.role === 'assistant'
              ? 'prose prose-zinc dark:prose-invert max-w-none'
              : ''
          }`}
        >
          {message.role === 'assistant' ? (
            <div className="markdown-content text-foreground/90">
              <Markdown>{formatFollowUpQuestions(message.content)}</Markdown>
            </div>
          ) : (
            <p className="text-primary leading-relaxed">{message.content}</p>
          )}
        </div>
      </div>
    </motion.div>
  );
}
