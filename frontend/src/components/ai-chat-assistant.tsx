import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Send, Bot, User, Loader2, Sparkles, Clock3, AlertCircle, RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { apiRequest, getQueryFn } from "@/lib/queryClient";
import { useTranslation } from "react-i18next";
import { useCurrency } from "@/contexts/currency-context";

type WorkflowKind = "buyer_assistance" | "seller_listing" | "support_triage";
type WorkflowRun = { id: string; kind: WorkflowKind; status: string; createdAt: string };
type WorkflowRunsResponse = { runs: WorkflowRun[] };
type WorkflowResponse = {
  id: string;
  reply?: string;
  available: boolean;
  draftOnly: true;
  status: string;
  requiresConfirmation: false;
};
type SignedInUser = { id?: string; role?: string; email?: string };

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  note?: string;
  workflow?: WorkflowKind;
}

export function AIChatAssistant() {
  const { t, i18n } = useTranslation();
  const { region, currency } = useCurrency();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content: t("chat.welcome"),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [workflow, setWorkflow] = useState<WorkflowKind>("buyer_assistance");
  const scrollRef = useRef<HTMLDivElement>(null);
  const { data: user, isLoading: isCheckingUser } = useQuery<SignedInUser | null>({
    queryKey: ["/api/auth/user"],
    queryFn: getQueryFn<SignedInUser | null>({ on401: "returnNull" }),
    retry: false,
    staleTime: 60_000,
  });
  const history = useQuery<WorkflowRunsResponse>({
    queryKey: ["/api/ai/workflows", user?.id ?? user?.email ?? null],
    queryFn: async () => (await apiRequest("GET", "/api/ai/workflows")).json(),
    enabled: Boolean(user),
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    const toggleHandler = () => setIsOpen((prev) => !prev);
    const openHandler = () => setIsOpen(true);
    window.addEventListener("toggle-ai-chat", toggleHandler);
    window.addEventListener("open-ai-chat", openHandler);
    return () => {
      window.removeEventListener("toggle-ai-chat", toggleHandler);
      window.removeEventListener("open-ai-chat", openHandler);
    };
  }, []);

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: input.trim(),
      workflow,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    try {
      let data: WorkflowResponse;
      const conversationHistory = messages
        .filter((message) => message.workflow === workflow && message.id !== "welcome")
        .slice(-6)
        .map((message) => ({
          role: message.role,
          content: message.content.slice(0, 500),
        }));
      try {
        const response = await apiRequest("POST", "/api/ai/workflows", {
          kind: workflow,
          message: userMessage.content,
          conversationHistory,
          locale: {
            country: region.code,
            currency,
            language: i18n.language,
          },
        });
        data = await response.json();
      } catch (workflowError: unknown) {
        const error = workflowError as { status?: number; message?: string };
        const status = error.status ?? Number(error.message?.match(/^(\d{3}):/)?.[1]);
        if (workflow !== "buyer_assistance" || (status !== 404 && status !== 501)) throw workflowError;

        // Keep the existing buyer chat available while the workflow endpoint is rolled out.
        const response = await apiRequest("POST", "/api/chat", {
          message: userMessage.content,
          conversationHistory: conversationHistory.map(({ role, content }) => ({ role, content })),
        });
        const legacy = await response.json();
        data = {
          id: `legacy-${Date.now()}`,
          reply: legacy.reply,
          available: legacy.available !== false,
          draftOnly: true,
          status: "available",
          requiresConfirmation: false,
        };
      }

      const assistantMessage: Message = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: data.reply || (data.available
          ? t("chat.no_response")
          : "This workflow is currently unavailable. No action was taken."),
        note: data.draftOnly ? `Workflow status: ${data.status}. This response is guidance only; it does not perform an action.` : undefined,
        workflow,
      };

      setMessages((prev) => [...prev, assistantMessage]);
      if (user) void history.refetch();
    } catch (error: any) {
      console.error("Chat error:", error);
      const status = error?.status ?? (typeof error?.message === "string" && error.message.match(/^(\d{3}):/)?.[1]);
      let content = t("chat.error_generic");
      if (status === 401 || String(error?.message || "").includes("401")) {
        content = t("chat.error_auth");
      } else if (status === 429 || String(error?.message || "").includes("429")) {
        content = t("chat.error_rate_limit");
      } else if (String(error?.message || "").toLowerCase().includes("failed to fetch")) {
        content = t("chat.error_network");
      }
      const errorMessage: Message = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content,
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const suggestedQuestions = [
    t("chat.q1"),
    t("chat.q2"),
    t("chat.q3"),
    t("chat.q4"),
  ];

  const workflowLabel: Record<WorkflowKind, string> = {
    buyer_assistance: "Buyer assistance",
    seller_listing: "Seller listing draft",
    support_triage: "Support triage",
  };

  const workflowHistoryError = history.error as { status?: number; message?: string } | null;
  const historyForbidden = workflowHistoryError?.status === 401 || workflowHistoryError?.status === 403
    || /^(401|403):/.test(workflowHistoryError?.message ?? "");

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-[188px] right-3 z-[9999] flex max-h-[min(760px,calc(100dvh-220px))] w-[380px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-emerald-900/15 bg-background shadow-2xl md:bottom-[128px] md:right-4"
            data-testid="chat-dialog"
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-primary to-green-600 p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                  <Bot className="h-5 w-5 text-white" />
                </div>
                <div>
                  <h3 className="font-semibold text-white">{t("chat.title")}</h3>
                  <p className="text-xs text-white/80">{t("chat.powered_by_ai")}</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                className="text-white hover:bg-white/20"
                data-testid="button-close-chat"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <div className="space-y-3 border-b border-emerald-950/10 bg-[#f7faf5] px-4 py-3">
              <div className="grid grid-cols-[1fr_auto] items-center gap-2">
                <label htmlFor="ai-workflow-kind" className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-emerald-950">
                  Assistance mode
                </label>
                <select
                  id="ai-workflow-kind"
                  value={workflow}
                  onChange={(event) => setWorkflow(event.target.value as WorkflowKind)}
                  disabled={isLoading}
                  className="h-8 max-w-[190px] rounded-lg border border-emerald-900/15 bg-white px-2 text-xs font-bold text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                >
                  {(Object.keys(workflowLabel) as WorkflowKind[]).map((kind) => (
                    <option key={kind} value={kind}>{workflowLabel[kind]}</option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600">
                {workflow === "seller_listing"
                  ? "Seller listing help returns a draft only. Nothing is saved, sent, or purchased."
                  : workflow === "support_triage"
                    ? "Support triage offers guidance only; it does not change an account or case."
                    : "Buyer assistance offers guidance only; it does not place orders or make purchases."}
              </p>
              {user && (
                <div className="border-t border-emerald-950/10 pt-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-600">
                      <Clock3 className="h-3 w-3" aria-hidden="true" /> Recent activity
                    </p>
                    <button
                      type="button"
                      onClick={() => void history.refetch()}
                      disabled={history.isFetching}
                      aria-label="Refresh workflow activity"
                      className="rounded p-1 text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${history.isFetching ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                  {history.isLoading ? (
                    <div className="h-7 animate-pulse rounded-md bg-emerald-900/5" aria-label="Loading workflow activity" />
                  ) : history.isError ? (
                    <div className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-600">
                      <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-700" />
                      <span>{historyForbidden ? "Activity history is not available for this account." : "Activity history could not be loaded."}</span>
                    </div>
                  ) : history.data?.runs?.length ? (
                    <ul className="space-y-1">
                      {history.data.runs.slice(0, 3).map((run) => (
                        <li key={run.id} className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="truncate font-semibold text-slate-700">{workflowLabel[run.kind] ?? run.kind.replaceAll("_", " ")}</span>
                          <span className="shrink-0 text-slate-500">{run.status} · {new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" }).format(new Date(run.createdAt))}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500">No workflow activity yet.</p>
                  )}
                </div>
              )}
              {!user && !isCheckingUser && (
                <p className="border-t border-emerald-950/10 pt-2 text-[10px] text-slate-500">Sign in to view your workflow activity.</p>
              )}
            </div>

            <ScrollArea className="min-h-0 flex-1 p-4" ref={scrollRef}>
              <div className="space-y-4">
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex gap-3 ${message.role === "user" ? "flex-row-reverse" : ""}`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                        message.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted"
                      }`}
                    >
                      {message.role === "user" ? (
                        <User className="h-4 w-4" />
                      ) : (
                        <Bot className="h-4 w-4" />
                      )}
                    </div>
                    <div
                      className={`rounded-2xl px-4 py-2.5 max-w-[80%] ${
                        message.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted"
                      }`}
                    >
                        <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                        {message.note && <p className="mt-1.5 border-t border-emerald-900/10 pt-1.5 text-[10px] leading-relaxed text-slate-500">{message.note}</p>}
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex gap-3">
                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div className="bg-muted rounded-2xl px-4 py-3">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                  </div>
                )}

                {messages.length === 1 && !isLoading && (
                  <div className="mt-4">
                    <p className="text-xs text-muted-foreground mb-2">{t("chat.try_asking")}</p>
                    <div className="flex flex-wrap gap-2">
                      {suggestedQuestions.map((question, i) => (
                        <Badge
                          key={i}
                          variant="secondary"
                          className="cursor-pointer text-xs"
                          onClick={() => {
                            setInput(question);
                          }}
                          data-testid={`suggested-question-${i}`}
                        >
                          {question}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </ScrollArea>

            <div className="p-4 border-t bg-background/50">
              <div className="flex gap-2">
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder={t("chat.placeholder")}
                  disabled={isLoading}
                  className="flex-1"
                  data-testid="input-chat-message"
                />
                <Button
                  onClick={sendMessage}
                  disabled={!input.trim() || isLoading}
                  size="icon"
                  data-testid="button-send-message"
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        className="fixed bottom-[124px] right-3 z-[9999] md:bottom-[60px] md:right-4"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
      >
        <Button
          onClick={() => setIsOpen(!isOpen)}
          aria-label={isOpen ? t("chat.close_label") : t("chat.open_label")}
          className="h-12 w-12 md:h-14 md:w-14 p-0 rounded-full bg-gradient-to-br from-primary to-green-600 shadow-xl shadow-primary/40 ring-2 ring-white/40 hover:shadow-primary/60 transition-shadow flex items-center justify-center"
          data-testid="button-open-chat"
        >
          {isOpen ? (
            <X className="h-5 w-5 md:h-6 md:w-6 text-white" strokeWidth={2.5} />
          ) : (
            <span className="relative flex items-center justify-center">
              <span className="absolute inline-flex h-full w-full rounded-full bg-white/30 opacity-60 animate-ping" />
              <Bot className="h-5 w-5 md:h-6 md:w-6 text-white relative z-10" strokeWidth={2.2} />
              <Sparkles className="h-3 w-3 absolute -top-1.5 -right-1.5 text-yellow-300 drop-shadow z-10" strokeWidth={2.5} />
            </span>
          )}
        </Button>
      </motion.div>
    </>
  );
}
