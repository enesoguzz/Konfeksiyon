import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Elle çizilmiş çizgi ikonlar (24×24). Emoji yerine; her platformda aynı görünür. */
export type IconName =
  | 'machine'
  | 'clipboard'
  | 'roll'
  | 'people'
  | 'cheque'
  | 'news'
  | 'scissors'
  | 'box'
  | 'building'
  | 'bank'
  | 'tag'
  | 'gear'
  | 'sound'
  | 'mute'
  | 'warning'
  | 'chart'
  | 'star'
  | 'map'
  | 'store'
  | 'person';

export function Icon({ name, size = 22, color = '#1C1D1A', strokeWidth = 1.8 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const p = { stroke: color, strokeWidth, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {(() => {
        switch (name) {
          case 'machine': // yandan dikiş makinesi
            return (
              <>
                <Path d="M3 20h18" {...p} />
                <Path d="M5 20v-3h4V9h10v4h-2v3" {...p} />
                <Path d="M5 9V6h14v3" {...p} />
                <Path d="M17 16v2" {...p} />
                <Circle cx={8} cy={7.5} r={0.6} fill={color} />
              </>
            );
          case 'person':
            return (
              <>
                <Circle cx={12} cy={8} r={3.6} {...p} />
                <Path d="M4.5 20.5c.8-4.2 3.8-6.3 7.5-6.3s6.700 2.100 7.500 6.300" {...p} />
              </>
            );
          case 'clipboard':
            return (
              <>
                <Rect x={5} y={4} width={14} height={17} rx={1.5} {...p} />
                <Path d="M9 4V3h6v1" {...p} />
                <Path d="M8 10h8M8 14h8M8 18h5" {...p} />
              </>
            );
          case 'roll': // kumaş topu
            return (
              <>
                <Path d="M7 5h10a3 7 0 0 1 0 14H7" {...p} />
                <Path d="M7 5a3 7 0 0 0 0 14a3 7 0 0 0 0-14z" {...p} />
                <Circle cx={7} cy={12} r={1} {...p} />
                <Path d="M17 19h4" {...p} />
              </>
            );
          case 'people':
            return (
              <>
                <Circle cx={9} cy={8} r={3} {...p} />
                <Path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6" {...p} />
                <Path d="M16 5.5a3 3 0 0 1 0 5.5M17.5 14.5c2 .8 3.5 2.8 3.5 5.5" {...p} />
              </>
            );
          case 'cheque':
            return (
              <>
                <Rect x={2.5} y={6} width={19} height={12} rx={1} {...p} />
                <Path d="M6 10h6M6 14h3M14 15c1-2 2 1 3-1s1.5 0 2-.5" {...p} />
              </>
            );
          case 'news':
            return (
              <>
                <Path d="M4 5h13v14H6a2 2 0 0 1-2-2z" {...p} />
                <Path d="M17 9h3v8a2 2 0 0 1-2 2h-1" {...p} />
                <Path d="M7 9h7M7 12h7M7 15h4" {...p} />
              </>
            );
          case 'scissors':
            return (
              <>
                <Circle cx={6} cy={7} r={2.5} {...p} />
                <Circle cx={6} cy={17} r={2.5} {...p} />
                <Path d="M8 8.5L20 17M8 15.5L20 7" {...p} />
              </>
            );
          case 'box':
            return (
              <>
                <Path d="M3 8l9-4 9 4-9 4z" {...p} />
                <Path d="M3 8v9l9 4 9-4V8M12 12v9" {...p} />
              </>
            );
          case 'building':
            return (
              <>
                <Path d="M3 21V10l6-3v3l6-3v3l6-3v14z" {...p} />
                <Path d="M7 15h2M11 15h2M15 15h2M3 21h18" {...p} />
              </>
            );
          case 'bank':
            return (
              <>
                <Path d="M3 9l9-5 9 5z" {...p} />
                <Path d="M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18" {...p} />
              </>
            );
          case 'tag':
            return (
              <>
                <Path d="M3 12V4h8l10 10-8 8z" {...p} />
                <Circle cx={7.5} cy={8.5} r={1.3} {...p} />
              </>
            );
          case 'gear':
            return (
              <>
                <Circle cx={12} cy={12} r={3} {...p} />
                <Path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" {...p} />
              </>
            );
          case 'sound':
            return (
              <>
                <Path d="M4 9h4l5-4v14l-5-4H4z" {...p} />
                <Path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" {...p} />
              </>
            );
          case 'mute':
            return (
              <>
                <Path d="M4 9h4l5-4v14l-5-4H4z" {...p} />
                <Path d="M17 9l5 6M22 9l-5 6" {...p} />
              </>
            );
          case 'warning':
            return (
              <>
                <Path d="M12 3l10 18H2z" {...p} />
                <Path d="M12 10v5" {...p} />
                <Circle cx={12} cy={18} r={0.7} fill={color} />
              </>
            );
          case 'chart':
            return (
              <>
                <Path d="M4 20V4M4 20h16" {...p} />
                <Path d="M7 16l4-5 3 3 5-7" {...p} />
              </>
            );
          case 'map': // katlanmış harita
            return (
              <>
                <Path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" {...p} />
                <Path d="M9 4v14M15 6v14" {...p} />
              </>
            );
          case 'store': // tenteli dükkân
            return (
              <>
                <Path d="M4 4h16l1.5 5h-19z" {...p} />
                <Path d="M4.5 9v11h15V9M10 20v-6h4v6" {...p} />
              </>
            );
          case 'star':
            return <Path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" {...p} />;
        }
      })()}
    </Svg>
  );
}
