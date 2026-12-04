'use client';

import {
  type CSSProperties,
  memo,
  useEffect,
  useRef,
  useState
} from 'react';
import { type RawTileInfo, type TileLanguageProps } from 'types';
import { tileWords } from 'utils/words';
import IFrame from 'utils/IFrame';

type Props = {
  /** Link to track, playlist, ... */
  link?: string;
  /** Color theme */
  theme?: 'light' | 'dark';
  /** Auto play */
  autoPlay?: boolean;
  /** Pre-resolved official SoundCloud embed url (set by editor on input) */
  embedSrc?: string;
};

const SOUNDCLOUD_DOMAIN = 'soundcloud.com';

/** Heights (px) of the player's own top loading bar and bottom privacy strip */
const SC_TOP_BAR = 3;
const SC_BOTTOM_STRIP = 16;

/*
 * The visual player for a profile or playlist keeps its artwork at a fixed
 * 169px (ending 170px down the iframe) until the iframe is about 265px tall,
 * then adds a track list below. Tiles between those sizes would show an empty
 * light gap (or a sliver of the list) under the artwork. For those tiles we
 * render the player at the nearest clean size and scale it to fit:
 * - artwork only: 167px visible (iframe 186px)
 * - artwork + full track list: 246px visible (iframe 265px)
 */
const ARTWORK_ONLY_HEIGHT = 167;
const WITH_LIST_HEIGHT = 246;
const SCALE_SPLIT = Math.sqrt(ARTWORK_ONLY_HEIGHT * WITH_LIST_HEIGHT);

/** Visual player showing several sounds (profile, playlist), not one track */
const isMultiSoundVisual = (src: string) => {
  try {
    const url = new URL(src);
    if (url.searchParams.get('visual') !== 'true') return false;
    return !/\/tracks\//.test(url.searchParams.get('url') || '');
  } catch (_error) {
    return false;
  }
};

/** Player height (before scaling) and scale for a tile of the given height */
const fitPlayer = (tileHeight: number) => {
  if (tileHeight <= ARTWORK_ONLY_HEIGHT || tileHeight >= WITH_LIST_HEIGHT)
    return null;
  const base =
    tileHeight <= SCALE_SPLIT ? ARTWORK_ONLY_HEIGHT : WITH_LIST_HEIGHT;
  return { base, scale: tileHeight / base };
};

const FALLBACK_LINK =
  'https://soundcloud.com/carl-cox/sets/permission-to-smoke';

const parseLink = (rawLink: string) => {
  if (typeof rawLink !== 'string') {
    console.error('Invalid link provided:', rawLink);
    return '';
  }

  try {
    const url = new URL(rawLink, `https://${SOUNDCLOUD_DOMAIN}`);

    if (!url.hostname.includes(SOUNDCLOUD_DOMAIN)) {
      console.error('Not a valid Soundcloud link:', rawLink);
      return '';
    }

    // Extract the path for embedding
    return url.pathname;
  } catch (_error) {
    console.error('Invalid URL:', rawLink);
    return '';
  }
};

const resolveInputLink = async (value: string) => {
  try {
    const rawLink = (value as string) || FALLBACK_LINK;
    const resolvedLink = await fetch(
      `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(rawLink)}`
    );
    if (!resolvedLink.ok)
      throw new Error(`oEmbed failed: ${resolvedLink.status}`);

    const data = await resolvedLink.json();
    const iFrameSrc =
      typeof data.html === 'string' ? data.html.match(/src="([^"]+)"/) : null;

    if (!iFrameSrc) throw new Error('No iframe src in oEmbed response');

    const url = new URL(iFrameSrc[1]);
    return { embedSrc: url.toString() };
  } catch (error) {
    return {};
  }
};

const constructSrc = (embedSrc: string, autoPlay: boolean, theme: string) => {
  try {
    const url = new URL(embedSrc);
    const searchParams = url.searchParams;

    searchParams.set('auto_play', autoPlay ? 'true' : 'false');
    searchParams.set('color', theme === 'dark' ? '%232d252d' : '%23ff5500');

    url.search = searchParams.toString();
    return url.toString();
  } catch (error) {
    return embedSrc;
  }
};

export const SoundCloud = (props: Props & TileLanguageProps) => {
  const theme = props.theme || 'light';
  const autoPlay = props.autoPlay ?? false;

  const src = props.embedSrc
    ? constructSrc(props.embedSrc, autoPlay, theme)
    : `https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/playlists/soundcloud%253Aplaylists%253A2052945276&color=%23ff5500&auto_play=false`;

  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setBox((prev) =>
        prev && prev.w === width && prev.h === height
          ? prev
          : { w: width, h: height }
      );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fit =
    box && box.w > 0 && isMultiSoundVisual(src) ? fitPlayer(box.h) : null;

  // SoundCloud's player draws a 3px orange loading bar on top (it stays at
  // 100% after load) and a 16px light-grey "Privacy policy" strip at the
  // bottom. Make the iframe taller and shift it up so both fall outside the
  // tile, which clips them away.
  const frameStyle: CSSProperties = fit
    ? {
        position: 'absolute',
        left: 0,
        top: 0,
        width: box!.w / fit.scale,
        height: fit.base + SC_TOP_BAR + SC_BOTTOM_STRIP,
        transformOrigin: '0 0',
        transform: `translateY(${-SC_TOP_BAR * fit.scale}px) scale(${fit.scale})`,
        border: 0,
        display: 'block'
      }
    : {
        position: 'absolute',
        left: 0,
        top: -SC_TOP_BAR,
        width: '100%',
        height: `calc(100% + ${SC_TOP_BAR + SC_BOTTOM_STRIP}px)`,
        border: 0,
        display: 'block'
      };

  return (
    <div
      ref={boxRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        clipPath: 'inset(0 round var(--tile-radius))'
      }}
    >
      <IFrame
        style={frameStyle}
        src={src}
        frameBorder={0}
        allow="autoplay"
        loading="lazy"
        title={tileWords(props.language).embeddedContent}
      />
    </div>
  );
};

export const tile: RawTileInfo<'soundcloud', Props> = {
  name: 'soundcloud',
  license: { type: 'MIT', fullText: 'MIT' },
  author: {
    name: 'own.page',
    url: 'https://own.page'
  },
  accessibility: {
    rating: 'AA',
    standard: 'WCAG 2.1'
  },
  cookieInformation: [
    {
      type: 'necessary',
      description:
        'Essential for authentication, security, fraud prevention and core platform functionality.'
    },
    {
      type: 'functional',
      description:
        'Enables enhanced features and personalization including user preferences and content settings.'
    },
    {
      type: 'analytics',
      description:
        'Tracks usage patterns and performance metrics to improve platform experience.'
    },
    {
      type: 'targeting',
      description:
        'Used for personalized advertising and content recommendations across platforms.'
    }
  ],
  origin: 'https://soundcloud.com/',
  minDimensions: {
    w: 4,
    h: 2
  },
  maxDimensions: (props) => {
    const contentPath = parseLink(props.link || FALLBACK_LINK);
    const isTrack = !contentPath.includes('/sets/'); // Sets are playlists in SoundCloud
    return {
      w: Infinity,
      h: isTrack ? 4 : Infinity
    };
  },
  props: {
    link: {
      slowLoad: true,
      onInput: async ({ value }) => {
        return await resolveInputLink(value as string);
      }
    },
    theme: { slowLoad: false, defaultValue: 'light' },
    autoPlay: { slowLoad: false, defaultValue: false },
    embedSrc: { render: false }
  },
  Component: memo(SoundCloud)
};
