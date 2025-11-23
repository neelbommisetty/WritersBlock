import { useEffect, useRef, useCallback } from 'react';

export interface UseInfiniteScrollOptions {
  /**
   * Whether there are more items to load
   */
  hasMore: boolean;
  /**
   * Whether data is currently being loaded
   */
  isLoading: boolean;
  /**
   * Callback to load more data
   */
  onLoadMore: () => void | Promise<void>;
  /**
   * Optional root element for Intersection Observer (defaults to viewport)
   */
  root?: Element | null;
  /**
   * Margin around the root element (e.g., "100px" to trigger 100px before reaching the bottom)
   */
  rootMargin?: string;
  /**
   * Threshold for triggering (0.0 to 1.0, default 0.1 means trigger when 10% visible)
   */
  threshold?: number;
}

/**
 * Hook for infinite scroll functionality using Intersection Observer.
 * Returns a ref that should be attached to a sentinel element at the bottom of the list.
 *
 * @example
 * ```tsx
 * const { sentinelRef, hasMore, isLoading } = useInfiniteScroll({
 *   hasMore: total > items.length,
 *   isLoading,
 *   onLoadMore: async () => {
 *     const nextPage = await fetchPage(items.length);
 *     setItems([...items, ...nextPage]);
 *   },
 * });
 *
 * return (
 *   <div>
 *     {items.map(item => <Item key={item.id} {...item} />)}
 *     {hasMore && <div ref={sentinelRef}>Loading more...</div>}
 *   </div>
 * );
 * ```
 */
export const useInfiniteScroll = ({
  hasMore,
  isLoading,
  onLoadMore,
  root = null,
  rootMargin = '100px',
  threshold = 0.1,
}: UseInfiniteScrollOptions) => {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const isLoadingRef = useRef(false);

  const handleLoadMore = useCallback(async () => {
    if (isLoadingRef.current || !hasMore || isLoading) {
      return;
    }

    isLoadingRef.current = true;
    try {
      await onLoadMore();
    } finally {
      isLoadingRef.current = false;
    }
  }, [hasMore, isLoading, onLoadMore]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) {
      return;
    }

    // Disconnect existing observer if any
    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    // Create new observer
    observerRef.current = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting && hasMore && !isLoading && !isLoadingRef.current) {
          void handleLoadMore();
        }
      },
      {
        root,
        rootMargin,
        threshold,
      },
    );

    observerRef.current.observe(sentinel);

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, [hasMore, isLoading, handleLoadMore, root, rootMargin, threshold]);

  return {
    sentinelRef,
  };
};

