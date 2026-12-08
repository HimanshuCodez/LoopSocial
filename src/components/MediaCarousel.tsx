import { useCallback, useState, type ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { mediaDisplayHeight } from '../lib/mediaLayout';

function MediaPage({
  id,
  width,
  height,
  reportRatio,
  children,
}: {
  id: string;
  width: number;
  height: number;
  reportRatio: (id: string, ratio: number) => void;
  children: (onAspectRatio: (ratio: number) => void) => ReactNode;
}) {
  const onAspectRatio = useCallback((ratio: number) => reportRatio(id, ratio), [id, reportRatio]);
  return <View style={{ width, height }}>{children(onAspectRatio)}</View>;
}

// Each page fits the visible media. Very tall media fits within the screen without cropping.
export function MediaCarousel<Item extends { id: string }>({
  items,
  height,
  aspectRatio,
  renderItem,
}: {
  items: Item[];
  height?: number;
  aspectRatio?: (item: Item) => number | undefined;
  renderItem: (
    item: Item,
    index: number,
    height: number,
    onAspectRatio: (ratio: number) => void,
  ) => ReactNode;
}) {
  const { height: screenHeight } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const reportRatio = useCallback((id: string, value: number) => {
    setRatios((current) => (current[id] === value ? current : { ...current, [id]: value }));
  }, []);
  const item = items[Math.min(page, items.length - 1)];
  const ratio = item ? (ratios[item.id] ?? aspectRatio?.(item)) : undefined;
  const displayHeight = height ?? mediaDisplayHeight(width, ratio, screenHeight * 0.75);
  return (
    <View style={{ width: '100%' }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={{ height: displayHeight }}
          contentContainerStyle={{ alignItems: 'flex-start' }}
          onScroll={(event) => {
            const { contentOffset, layoutMeasurement } = event.nativeEvent;
            setPage(Math.round(contentOffset.x / layoutMeasurement.width));
          }}
          scrollEventThrottle={32}
        >
          {items.map((entry, index) => (
            <MediaPage
              key={entry.id}
              id={entry.id}
              width={width}
              height={displayHeight}
              reportRatio={reportRatio}
            >
              {(onAspectRatio) => renderItem(entry, index, displayHeight, onAspectRatio)}
            </MediaPage>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
