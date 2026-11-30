'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircleIcon,
  BrainCircuitIcon,
  GithubIcon,
  PanelRightOpen,
} from 'lucide-react';

import { useScrollToBottom } from '@/lib/hooks/use-scroll-to-bottom';

import { DownloadReportButton } from './download-report';
import { MultimodalInput } from './input';
import {
  type ChatMessage,
  PreviewMessage,
  type ProgressStep,
} from './message';
import { ResearchProgress } from './research-progress';

async function extractErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const data = (await response.json()) as {
      error?: string;
      message?: string;
    };
    return data.error || data.message || fallback;
  } catch {
    return `${fallback} (HTTP ${response.status})`;
  }
}

export function Chat({
  initialMessages,
}: {
  id?: string;
  initialMessages: ChatMessage[];
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<ProgressStep[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [containerRef, messagesEndRef] = useScrollToBottom<HTMLDivElement>();
  const abortControllerRef = useRef<AbortController | null>(null);

  const [finalReport, setFinalReport] = useState<string | null>(null);
  const [stage, setStage] = useState<'initial' | 'feedback' | 'researching'>(
    'initial',
  );
  const [initialQuery, setInitialQuery] = useState('');
  const [showProgress, setShowProgress] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      abortControllerRef.current?.abort();
    };
  }, []);

  const hasStartedResearch =
    progress.filter(
      step =>
        step.type !== 'report' ||
        step.content.includes('Generating') ||
        step.content.includes('Synthesizing'),
    ).length > 0;

  const sendResearchQuery = async (
    query: string,
    config: { breadth: number; depth: number; modelId: string },
  ): Promise<boolean> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let hadError = false;
    let receivedReport = false;

    try {
      setIsLoading(true);
      setErrorMessage(null);
      setProgress([]);
      setFinalReport(null);

      setMessages(prev => [
        ...prev,
        {
          id: `${Date.now()}-start`,
          role: 'assistant',
          content: 'Starting in-depth research based on your inputs...',
        },
      ]);

      const response = await fetch('/api/research', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          query,
          breadth: config.breadth,
          depth: config.depth,
          modelId: config.modelId,
        }),
      });

      if (!response.ok) {
        const message = await extractErrorMessage(
          response,
          'Failed to start research request.',
        );
        throw new Error(message);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Unable to read research stream from server.');
      }

      const textDecoder = new TextDecoder();
      let buffer = '';
      const reportParts: string[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += textDecoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          if (!part.startsWith('data: ')) continue;
          const jsonStr = part.substring(6).trim();
          if (!jsonStr) continue;

          try {
            const event = JSON.parse(jsonStr) as {
              type: string;
              step?: ProgressStep;
              report?: string;
              content?: string;
              message?: string;
            };

            if (event.type === 'progress' && event.step) {
              const step = event.step;
              setProgress(prev => {
                if (
                  prev.length > 0 &&
                  prev[prev.length - 1].content === step.content
                ) {
                  return prev;
                }
                return [...prev, step];
              });
            } else if (event.type === 'result' && event.report) {
              receivedReport = true;
              const report = event.report;
              setFinalReport(report);
              setMessages(prev => [
                ...prev,
                {
                  id: `${Date.now()}-report`,
                  role: 'assistant',
                  content: report,
                },
              ]);
            } else if (event.type === 'report_part' && event.content) {
              reportParts.push(event.content);
            } else if (event.type === 'error') {
              hadError = true;
              const msg =
                event.message || 'An error occurred while conducting research.';
              setErrorMessage(msg);
              setMessages(prev => [
                ...prev,
                {
                  id: `${Date.now()}-error`,
                  role: 'assistant',
                  content: `Research failed: ${msg}`,
                },
              ]);
            }
          } catch (e) {
            console.error('Error parsing SSE event:', e);
          }
        }
      }

      if (!hadError && reportParts.length > 0) {
        receivedReport = true;
        const fullReport = reportParts.join('\n');
        setFinalReport(fullReport);
        setMessages(prev => [
          ...prev,
          {
            id: `${Date.now()}-report`,
            role: 'assistant',
            content: fullReport,
          },
        ]);
      }

      if (!hadError && !receivedReport) {
        hadError = true;
        const msg = 'Research stream ended before a report was generated.';
        setErrorMessage(msg);
        setMessages(prev => [
          ...prev,
          {
            id: `${Date.now()}-incomplete`,
            role: 'assistant',
            content: `Research failed: ${msg}`,
          },
        ]);
      }

      return !hadError && receivedReport;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return false;
      }
      const msg =
        error instanceof Error
          ? error.message
          : 'There was an error conducting the research.';
      setErrorMessage(msg);
      setMessages(prev => [
        ...prev,
        {
          id: `${Date.now()}-error`,
          role: 'assistant',
          content: `Research failed: ${msg}`,
        },
      ]);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (
    userInput: string,
    config: { breadth: number; depth: number; modelId: string },
  ) => {
    if (!userInput.trim() || isLoading) return;

    setErrorMessage(null);
    setMessages(prev => [
      ...prev,
      {
        id: `${Date.now()}-user`,
        role: 'user',
        content: userInput,
      },
    ]);

    setIsLoading(true);

    if (stage === 'initial') {
      setMessages(prev => [
        ...prev,
        {
          id: 'thinking',
          role: 'assistant',
          content: 'Thinking...',
        },
      ]);

      setInitialQuery(userInput);

      try {
        const response = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: userInput,
            numQuestions: 3,
            modelId: config.modelId,
          }),
        });

        if (!response.ok) {
          const msg = await extractErrorMessage(
            response,
            'Failed to generate follow-up questions.',
          );
          throw new Error(msg);
        }

        const data = (await response.json()) as { questions?: string[] };
        const questions = Array.isArray(data.questions) ? data.questions : [];

        setMessages(prev => {
          const filtered = prev.filter(m => m.id !== 'thinking');
          if (questions.length > 0) {
            const formattedQuestions = questions
              .map((q, index) => `${index + 1}. ${q}`)
              .join('\n\n');
            return [
              ...filtered,
              {
                id: `${Date.now()}-questions`,
                role: 'assistant',
                content: `Please answer the following follow-up questions to help clarify your research:\n\n${formattedQuestions}`,
              },
            ];
          }
          return filtered;
        });

        if (questions.length > 0) {
          setStage('feedback');
        } else {
          setStage('researching');
          const succeeded = await sendResearchQuery(userInput, config);
          setStage('initial');
          if (succeeded) {
            setMessages(prev => [
              ...prev,
              {
                id: `${Date.now()}-complete`,
                role: 'assistant',
                content:
                  'Research session complete. You can ask another question to start a new session.',
              },
            ]);
          }
        }
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'There was an error generating follow-up questions.';
        setErrorMessage(msg);
        setMessages(prev => [
          ...prev.filter(m => m.id !== 'thinking'),
          {
            id: `${Date.now()}-feedback-error`,
            role: 'assistant',
            content: `Could not generate follow-up questions: ${msg}`,
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    } else if (stage === 'feedback') {
      const combined = `Initial Query: ${initialQuery}\nFollow-up Answers:\n${userInput}`;
      setStage('researching');
      try {
        const succeeded = await sendResearchQuery(combined, config);
        if (succeeded) {
          setMessages(prev => [
            ...prev,
            {
              id: `${Date.now()}-complete`,
              role: 'assistant',
              content:
                'Research session complete. You can ask another question to start a new session.',
            },
          ]);
        }
      } finally {
        setIsLoading(false);
        setStage('initial');
      }
    }
  };

  return (
    <div className="flex w-full h-full relative">
      {/* Main container with dynamic width */}
      <motion.div
        className={`mx-auto flex flex-col h-full pt-12 ${
          hasStartedResearch ? 'md:mr-0' : 'md:mx-auto'
        }`}
        initial={{ width: '100%', maxWidth: '800px' }}
        animate={{
          width: !isMobile && hasStartedResearch ? '55%' : '100%',
          maxWidth: !isMobile && hasStartedResearch ? '1000px' : '800px',
        }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
      >
        {/* Messages Container */}
        <div
          ref={containerRef}
          className={`${
            showProgress ? 'hidden md:block' : 'block'
          } flex-1 overflow-y-auto relative`}
        >
          {!hasStartedResearch && messages.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  type: 'spring',
                  stiffness: 100,
                  damping: 20,
                }}
                className="relative text-center space-y-4 p-4 md:p-12
                  before:absolute before:inset-0
                  before:bg-gradient-to-b before:from-primary/[0.03] before:to-primary/[0.01]
                  before:rounded-[32px] before:blur-xl before:-z-10
                  after:absolute after:inset-0
                  after:bg-gradient-to-br after:from-primary/[0.08] after:via-transparent after:to-primary/[0.03]
                  after:rounded-[32px] after:blur-md after:-z-20"
              >
                <motion.div
                  animate={{
                    y: [-2, 2, -2],
                    rotate: [-1, 1, -1],
                  }}
                  transition={{
                    duration: 5,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  className="relative"
                >
                  <motion.div
                    animate={{
                      scale: [1, 1.05, 1],
                      opacity: [0.8, 1, 0.8],
                    }}
                    transition={{
                      duration: 3,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="absolute inset-0 bg-gradient-to-r from-primary/20 to-primary/30 blur-2xl rounded-full -z-10"
                  />
                  <BrainCircuitIcon className="w-12 h-12 mx-auto text-primary drop-shadow-[0_0_15px_rgba(var(--primary),0.3)]" />
                </motion.div>

                <div className="space-y-2">
                  <motion.h2
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.2 }}
                    className="text-base md:text-2xl font-semibold bg-clip-text text-transparent bg-gradient-to-r from-primary via-primary/90 to-primary/80"
                  >
                    Open Deep Research
                  </motion.h2>

                  <motion.p
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.3 }}
                    className="text-xs md:text-base text-muted-foreground/80 max-w-[360px] mx-auto leading-relaxed"
                  >
                    Recursive web research powered by OpenAI-compatible models
                    and Firecrawl. Ask any question to generate a cited Markdown
                    report.
                  </motion.p>

                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.4 }}
                    className="pt-2"
                  >
                    <a
                      href="https://github.com/fdarkaou/open-deep-research"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-3 py-1.5 md:px-6 md:py-2.5 text-xs md:text-sm font-medium bg-gradient-to-r from-primary/10 to-primary/5 hover:from-primary/15 hover:to-primary/10 text-primary hover:text-primary/90 rounded-full transition-all duration-300 shadow-[0_0_0_1px_rgba(var(--primary),0.1)] hover:shadow-[0_0_0_1px_rgba(var(--primary),0.2)] hover:scale-[1.02]"
                    >
                      <GithubIcon className="w-4 h-4 mr-1.5" />
                      View source code
                    </a>
                  </motion.div>
                </div>
              </motion.div>
            </div>
          )}

          {/* Messages */}
          <div className="p-4 md:p-6 space-y-6">
            {messages.map(message => (
              <PreviewMessage key={message.id} message={message} />
            ))}
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
            <div ref={messagesEndRef} className="h-4" />
            {finalReport && (
              <div className="mt-4">
                <DownloadReportButton reportText={finalReport} />
              </div>
            )}
          </div>
        </div>

        {/* Input - Fixed to bottom */}
        <div className="sticky bottom-0">
          <div className="p-4 md:p-6 mx-auto">
            <MultimodalInput
              onSubmit={handleSubmit}
              isLoading={isLoading}
              placeholder={
                stage === 'initial'
                  ? 'What would you like to research?'
                  : stage === 'feedback'
                    ? 'Please provide your answers to the follow-up questions...'
                    : 'Research in progress...'
              }
            />
          </div>
        </div>
      </motion.div>

      {/* Research Progress Panel */}
      <motion.div
        className={`
          pt-12 fixed md:relative
          inset-0 md:inset-auto
          bg-background md:bg-transparent
          md:w-[45%]
          ${showProgress ? 'flex' : 'hidden md:flex'}
          ${hasStartedResearch ? 'md:flex' : 'md:hidden'}
        `}
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 20 }}
      >
        <ResearchProgress progress={progress} isLoading={isLoading} />
      </motion.div>

      {/* Mobile Toggle Button */}
      {hasStartedResearch && (
        <button
          type="button"
          onClick={() => setShowProgress(!showProgress)}
          className={`
            md:hidden
            fixed
            bottom-24
            right-4
            z-50
            p-3
            bg-primary
            text-primary-foreground
            rounded-full
            shadow-lg
            transition-transform
            ${showProgress ? 'rotate-180' : ''}
          `}
          aria-label="Toggle research progress"
        >
          <PanelRightOpen className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
