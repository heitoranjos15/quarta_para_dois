import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TabPanel, Tabs } from './Tabs';

const TABS = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
  { id: 'c', label: 'C' },
];
const panels = [
    <TabPanel key="a" id="a">panel a</TabPanel>,
    <TabPanel key="b" id="b">panel b</TabPanel>,
    <TabPanel key="c" id="c">panel c</TabPanel>,
];

describe('Tabs', () => {
  it('switches panels itself when not controlled', () => {
    render(<Tabs tabs={TABS} defaultTab="a">{panels}</Tabs>);
    expect(screen.getByText('panel a')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'B' }));
    expect(screen.getByText('panel b')).toBeTruthy();
    expect(screen.queryByText('panel a')).toBeNull();
  });

  it('follows `active` and only reports clicks when controlled', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Tabs tabs={TABS} active="b" onChange={onChange}>{panels}</Tabs>);
    expect(screen.getByText('panel b')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'B' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'C' }));
    expect(onChange).toHaveBeenCalledWith('c');
    expect(screen.getByText('panel b')).toBeTruthy();
    rerender(<Tabs tabs={TABS} active="c" onChange={onChange}>{panels}</Tabs>);
    expect(screen.getByText('panel c')).toBeTruthy();
  });
});
