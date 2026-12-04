import {useId, useRef, useState} from 'react';
import type {KeyboardEvent} from 'react';
import {Link} from 'react-router';
import type {Company, NewsSummary as Summary} from '../data/research';
import {useAiConnection} from '../lib/ai/use_connection';
import type {ResearchContext} from '../lib/research_prompt';
import {shortName} from '../lib/text';
import type {WeeklyVolatilityInsight} from '../lib/volatility';
import {NewsSummary} from './news_summary';
import {ResearchChat} from './research_chat';
import type {PendingChatPrompt} from './research_chat';

type CopilotTab = 'brief' | 'ask';

const TABS: ReadonlyArray<{id: CopilotTab; label: string}> = [
  {id: 'brief', label: 'AI Brief'},
  {id: 'ask', label: 'Ask AI'},
];

interface AiCopilotProps {
  company: Company;
  context: ResearchContext;
  volatility?: WeeklyVolatilityInsight;
  pendingPrompt?: PendingChatPrompt;
  onSummaryLoaded?: (summary: Summary | undefined) => void;
}

/**
 * Sticky right-column AI research copilot combining the sourced AI Brief
 * ("What's happening") and a context-aware plain-English Ask AI chat inside
 * an accessible tabbed interface.
 */
export function AiCopilot({
  company,
  context,
  volatility,
  pendingPrompt,
  onSummaryLoaded,
}: AiCopilotProps) {
  const connection = useAiConnection();
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Automatically switch to "Ask AI" whenever a new prompt arrives from a
  // figure explainer, insights card, or news article without needing an effect.
  const [selection, setSelection] = useState<{
    tab: CopilotTab;
    forPromptId: number;
  }>({tab: 'brief', forPromptId: 0});
  const activeTab: CopilotTab =
    pendingPrompt && pendingPrompt.id !== selection.forPromptId
      ? 'ask'
      : selection.tab;

  function selectTab(tab: CopilotTab, focusButton = false) {
    setSelection({tab, forPromptId: pendingPrompt?.id ?? 0});
    if (focusButton) {
      const index = TABS.findIndex(item => item.id === tab);
      tabRefs.current[index]?.focus();
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = TABS.findIndex(item => item.id === activeTab);
    let nextIndex: number | undefined;
    switch (event.key) {
      case 'ArrowRight':
        nextIndex = (currentIndex + 1) % TABS.length;
        break;
      case 'ArrowLeft':
        nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = TABS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    selectTab(TABS[nextIndex].id, true);
  }

  const briefTabId = `${baseId}-tab-brief`;
  const askTabId = `${baseId}-tab-ask`;

  return (
    <aside className="copilot" aria-label="AI Research Copilot">
      <div
        className="copilot__tabs"
        role="tablist"
        aria-label="AI research views"
        onKeyDown={handleTabKeyDown}
      >
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={node => {
                tabRefs.current[index] = node;
              }}
              id={tab.id === 'brief' ? briefTabId : askTabId}
              type="button"
              role="tab"
              className="copilot__tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(tab.id)}
            >
              {tab.label}
              {tab.id === 'ask' && connection && (
                <span className="copilot__live-dot" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        aria-labelledby={briefTabId}
        hidden={activeTab !== 'brief'}
      >
        <div className="copilot__panel-body">
          <NewsSummary
            company={company}
            volatility={volatility}
            onSummaryLoaded={onSummaryLoaded}
          />
          <div className="copilot__nudge">
            <p>Want something explained in plain English?</p>
            <button
              type="button"
              className="button"
              onClick={() => selectTab('ask')}
            >
              Ask AI about {company.ticker} →
            </button>
          </div>
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={askTabId}
        hidden={activeTab !== 'ask'}
      >
        <div className="copilot__panel-body">
          {connection ? (
            <ResearchChat
              key={`${company.ticker}:${connection.provider}:${connection.model}`}
              ticker={company.ticker}
              connection={connection}
              context={context}
              pendingPrompt={pendingPrompt}
              compact
            />
          ) : (
            <div className="copilot__connect">
              <h2 className="copilot__connect-title">
                Ask anything about {shortName(company)} in plain English
              </h2>
              <p className="copilot__connect-copy">
                Connect your own Claude, ChatGPT or Gemini account once and
                TickerLens will share {company.ticker}’s real numbers and latest
                headlines with your AI behind the scenes — so you can ask
                everyday questions without wrestling with finance jargon.
              </p>
              <div className="copilot__connect-actions">
                <Link className="button button--primary" to="/settings">
                  Connect your AI
                </Link>
                <Link
                  className="button button--quiet"
                  to={`/research/${encodeURIComponent(company.ticker)}`}
                >
                  Open full-page chat
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
