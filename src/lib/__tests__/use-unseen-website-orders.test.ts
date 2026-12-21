import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api/base', () => ({ default: { get } }));

import { useUnseenWebsiteOrders, WEBSITE_ORDER_ARRIVED, WEBSITE_ORDERS_SEEN } from '../use-unseen-website-orders';

const unseen = (count: number) => get.mockResolvedValue({ data: { count } });

describe('useUnseenWebsiteOrders', () => {
  beforeEach(() => get.mockReset());

  it('goes up when an order arrives and clears once it is seen', async () => {
    unseen(0);
    const { result } = renderHook(() => useUnseenWebsiteOrders(true));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    unseen(1);
    act(() => { window.dispatchEvent(new CustomEvent(WEBSITE_ORDER_ARRIVED)); });
    await waitFor(() => expect(result.current).toBe(1));
    unseen(0);
    act(() => { window.dispatchEvent(new CustomEvent(WEBSITE_ORDERS_SEEN, { detail: ['o1'] })); });
    await waitFor(() => expect(result.current).toBe(0));
  });

  it('asks nothing for a branch login', () => {
    renderHook(() => useUnseenWebsiteOrders(false));
    expect(get).not.toHaveBeenCalled();
  });
});
