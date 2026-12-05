import { useState } from 'react';
import React from 'react';

export interface Tab {
  id: string;
  label: string;
}

export interface TabsProps {
  tabs: Tab[];
  /** Controlled: the shown tab. Leave out to let Tabs track it itself. */
  active?: string;
  defaultTab?: string;
  onChange?: (id: string) => void;
  children: React.ReactNode;
}

export function Tabs({ tabs, active: controlled, defaultTab, onChange, children }: TabsProps) {
  const [internal, setInternal] = useState(defaultTab ?? tabs[0]?.id ?? '');
  const active = controlled ?? internal;
  const setActive = (id: string) => {
    setInternal(id);
    onChange?.(id);
  };

  // Find the active tab panel from children
  const activePanel = React.Children.toArray(children).find(
    (child) => React.isValidElement(child) && child.props.id === active
  );

  return (
    <div>
      <div role="tablist" className="flex overflow-x-auto border-b border-rule">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            onClick={() => setActive(t.id)}
            className={`shrink-0 px-4 py-2 border-b-2 font-medium text-sm transition-colors ${
              active === t.id
                ? 'border-accent text-ink'
                : 'border-transparent text-ink-3 hover:text-ink-2'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="py-4" data-active-tab={active}>
        {activePanel}
      </div>
    </div>
  );
}

export function TabPanel({ id, children }: { id: string; children: React.ReactNode }) {
  return <div data-tab-panel={id}>{children}</div>;
}