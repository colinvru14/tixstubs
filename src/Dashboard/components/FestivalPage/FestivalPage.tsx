import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faCalendarDays, faCheck, faCircleExclamation, faLocationDot, faPlus, faRotateRight, faStar, faTags, faTicket, faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { EmptyState, Notice, SheetEmpty } from '../../../CrowdNote/Message';
import { useStickyBubble } from '../../../CrowdNote/useStickyBubble';
import { api } from '../../../api';
import { useOpenEvent } from '../EventDetails/openEvent';
import { dateRange } from '../EventDetails/EventSheet';
import { CoverImage, daysFromToday, invalidateList, relativeLabel } from '../EventTile';
import { PostCard } from '../Feed/Feed';
import { AvatarStack, namesList } from '../People';
import { Stars } from '../StarRating';
import { Chat } from './Chat';
import { Forum } from './Forum';
import { Info } from './Info';
import { festivalPath } from './openFestivalPage';
import { PageData, problem } from './types';
import '../Band/css/BandPage.css';
import './css/FestivalPage.css';

const TABS = [
  { id: 'info', label: 'Info' },
  { id: 'forum', label: 'Forum' },
  { id: 'chat', label: 'Chat' },
  { id: 'ratings', label: 'Ratings' },
] as const;
type Tab = typeof TABS[number]['id'];

/** Pages already looked at this visit, so coming back shows them at once. */
const kept = new Map<number, PageData>();
export const clearFestivalPages = () => kept.clear();

interface Props {
  id: number;
  onBack: () => void;
  onOpenPost: (postId: number, compose: boolean) => void;
  /** It's one of your festivals now. */
  onAdded: () => void;
}

/** A festival or a single show, shared by everyone who's added it: what to know before going, a forum, a chat, and what people made of its shows. */
export function FestivalPage({ id, onBack, onOpenPost, onAdded }: Props) {
  const [data, setData] = useState<PageData | null>(kept.get(id) ?? null);
  const [failed, setFailed] = useState<'gone' | 'error' | null>(null);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [watchBusy, setWatchBusy] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const openEvent = useOpenEvent();
  const query = new URLSearchParams(location.search);
  const tab: Tab = TABS.find((t) => t.id === query.get('tab'))?.id ?? 'info';
  const topic = Number(query.get('topic')) || null;

  const load = useCallback(
    () =>
      api
        .get<PageData>('festival-page/', { params: { id } })
        .then(({ data }) => {
          kept.set(id, data);
          setData(data);
          setFailed(null);
        })
        .catch((error) => {
          console.error(error);
          setFailed(error.response?.status === 404 ? 'gone' : 'error');
        }),
    [id],
  );
  useEffect(() => {
    window.scrollTo(0, 0);
    load();
  }, [load]);

  // links that don't know which it is say /festival/
  const actual = data?.festival.kind;
  useEffect(() => {
    if (actual && !location.pathname.startsWith(`/${actual}/`)) navigate(festivalPath(id, tab, topic, actual), { replace: true, state: location.state });
  }, [actual, id, location.pathname, location.state, navigate, tab, topic]);

  const track = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  useStickyBubble(track, bubble, `${tab} ${data?.chat_new ?? 0} ${Boolean(data)}`);

  const chatRead = useCallback(() => setData((d) => (d && d.chat_new ? { ...d, chat_new: 0 } : d)), []);
  const kind = data?.festival.kind ?? (location.pathname.startsWith('/show/') ? 'show' : 'festival');
  const show = kind === 'show';
  const pick = (to: Tab) => navigate(festivalPath(id, to, null, kind), { replace: true, state: location.state });

  if (failed && !data) {
    return (
      <div className="band-page">
        <BackButton onBack={onBack} />
        {failed === 'gone' ? (
          <EmptyState icon={faTicket} title={`This ${kind} page isn’t open`} role="alert">
            It opens once a few people have added the {kind}. If you’re going, add it to your {show ? 'shows' : 'festivals'} first.
          </EmptyState>
        ) : (
          <EmptyState icon={faCircleExclamation} title={`Couldn’t load this ${kind}`} role="alert">
            Check your connection and try again.
            <button className="glass empty-action" onClick={load}><FontAwesomeIcon icon={faRotateRight} /> Try again</button>
          </EmptyState>
        )}
      </div>
    );
  }

  const festival = data?.festival;
  const over = festival ? (daysFromToday(festival.end_date) ?? 0) < 0 : false;
  const mine = data?.mine ?? null;

  const add = () => {
    if (!festival || adding) return;
    setAdding(true);
    setAddError('');
    const { name, start_date, end_date, location, cover_img } = festival;
    (show
      ? api.post('concerts/', { artist: name, shared_with: '', date: start_date, location, cover_img })
      : api.post('festivals/', { festival: name, start_date, end_date, location, cover_img }))
      .then(() => {
        invalidateList(show ? 'concerts/' : 'festivals/');
        onAdded();
        return load();
      })
      .catch((error) => setAddError(problem(error, 'Couldn’t add it. Please try again.')))
      .finally(() => setAdding(false));
  };
  const watch = () => {
    if (!data || watchBusy) return;
    setWatchBusy(true);
    setAddError('');
    const options = { params: { id } };
    (data.watching ? api.delete<{ watching: boolean }>('festival-page/watch/', options) : api.post<{ watching: boolean }>('festival-page/watch/', {}, options))
      .then(({ data: now }) => setData((d) => {
        if (!d) return d;
        const next = { ...d, watching: now.watching };
        kept.set(id, next);
        return next;
      }))
      .catch((error) => setAddError(problem(error, 'Couldn’t save that. Please try again.')))
      .finally(() => setWatchBusy(false));
  };
  const addButton = (
    <button type="button" className="glass glass-primary festival-add" onClick={add} disabled={adding}>
      <FontAwesomeIcon icon={faPlus} /> {adding ? 'Adding…' : over ? 'I was there' : 'I’m going'}
    </button>
  );

  return (
    <div className="band-page festival-page">
      <BackButton onBack={onBack} />

      <header className="band-hero">
        <CoverImage src={festival?.cover_img ?? ''} size="hero" className="band-cover" eager />
        <div className="band-hero-text">
          {festival && !over && <span className="festival-when">{(daysFromToday(festival.start_date) ?? 0) < 0 ? 'On now' : relativeLabel(festival.start_date)}</span>}
          <h1>{festival?.name ?? ''}</h1>
          {festival && (
            <ul className="festival-facts">
              <li><FontAwesomeIcon icon={faCalendarDays} /> {dateRange(festival.start_date, festival.end_date)}</li>
              {festival.location && <li><FontAwesomeIcon icon={faLocationDot} /> {festival.location}</li>}
              {festival.going > 0 && <li><FontAwesomeIcon icon={faUserGroup} /> {festival.going} {festival.going === 1 ? 'person' : 'people'} {over ? 'went' : 'going'}</li>}
            </ul>
          )}
        </div>
      </header>

      {data && festival && (
        <>
          <div className="festival-you">
            {mine ? (
              <>
                {data.with.length > 0 && <AvatarStack people={data.with} />}
                <span><FontAwesomeIcon icon={faCheck} /> {over ? 'You were there' : 'You’re going'}{data.with.length > 0 && ` with ${namesList(data.with)}`}</span>
                {openEvent && <button type="button" className="glass festival-stub" onClick={() => openEvent(show ? { kind: 'concert', id: mine, date: festival.start_date } : { kind: 'festival', id: mine })}><FontAwesomeIcon icon={faTicket} /> Your stub</button>}
              </>
            ) : (
              <>
                <span>{over ? 'Were you there?' : 'Going?'} Add it to join the forum and chat{over || show ? '' : ', and get a packing list'}.</span>
                {show && !over && (
                  <button type="button" className={`glass festival-stub${data.watching ? ' on' : ''}`} onClick={watch} disabled={watchBusy} aria-pressed={data.watching}>
                    <FontAwesomeIcon icon={data.watching ? faCheck : faTags} /> {data.watching ? 'Tracking prices' : 'Track prices'}
                  </button>
                )}
                {addButton}
              </>
            )}
          </div>
          {data.watching && !mine && !over && <p className="festival-watching">We’ll tell you if the cheapest ticket drops 10% or more. <button type="button" onClick={() => navigate('/go?account=1')}>Choose how</button></p>}
          {addError && <Notice>{addError}</Notice>}

          <nav className="festival-tabs" aria-label={show ? 'Show page' : 'Festival page'}>
            <div className="sheet-tabs-track glass-track" ref={track}>
              <span className="tab-bubble" ref={bubble} aria-hidden="true" />
              {TABS.map((t) => (
                <button key={t.id} type="button" className={`sheet-tab${tab === t.id ? ' active' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => pick(t.id)}>
                  {t.label}
                  {t.id === 'chat' && data.chat_new > 0 && tab !== 'chat' && <span className="festival-new" aria-label={`${data.chat_new} new`}>{data.chat_new > 99 ? '99+' : data.chat_new}</span>}
                </button>
              ))}
            </div>
          </nav>

          {tab === 'info' && <Info data={data} over={over} />}
          {tab === 'forum' && (
            <Forum
              pageId={id}
              kind={kind}
              canPost={mine !== null}
              topicId={topic}
              onOpenTopic={(t) => navigate(festivalPath(id, 'forum', t, kind), topic ? { replace: true, state: location.state } : { state: { from: 'festival' } })}
              onCloseTopic={() => ((location.state as { from?: string } | null)?.from === 'festival' ? navigate(-1) : navigate(festivalPath(id, 'forum', null, kind), { replace: true, state: location.state }))}
            />
          )}
          {tab === 'chat' && <Chat pageId={id} kind={kind} name={festival.name} canPost={mine !== null} addButton={addButton} onRead={chatRead} />}
          {tab === 'ratings' && <Ratings data={data} onOpenPost={onOpenPost} />}
        </>
      )}
      {!data && <div className="post skeleton band-review-skeleton" aria-busy="true" aria-label="Loading" />}
    </div>
  );
}

function BackButton({ onBack }: { onBack: () => void }) {
  return <button className="back-link glass post-back" onClick={onBack}><FontAwesomeIcon icon={faArrowLeft} /> Back</button>;
}

/** Public ratings, and your friends', of the shows people saw there. */
function Ratings({ data, onOpenPost }: { data: PageData; onOpenPost: Props['onOpenPost'] }) {
  const [more, setMore] = useState<Pick<PageData, 'posts' | 'next'>>({ posts: [], next: data.next });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const seen = new Set(data.posts.map((p) => p.id));
  const posts = [...data.posts, ...more.posts.filter((p) => !seen.has(p.id))];

  const loadMore = () => {
    setLoading(true);
    setFailed(false);
    api
      .get<Pick<PageData, 'posts' | 'next'>>('festival-page/', { params: { id: data.festival.id, before: more.next } })
      .then(({ data: page }) => setMore((m) => ({ posts: [...m.posts, ...page.posts], next: page.next })))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };

  return (
    <section className="festival-ratings" aria-label="Ratings">
      {data.average !== null && (
        <p className="band-average">
          <span className="band-average-number">{data.average.toFixed(1)}</span>
          <Stars value={data.average} className="band-average-stars" />
          <span className="band-average-count">{data.festival.kind === 'show' ? 'from' : 'across'} {data.count} {data.festival.kind === 'show' ? '' : 'rated '}{data.festival.kind === 'show' ? (data.count === 1 ? 'rating' : 'ratings') : (data.count === 1 ? 'show' : 'shows')}</span>
        </p>
      )}
      {posts.length === 0 ? (
        <SheetEmpty icon={<FontAwesomeIcon icon={faStar} />}>{data.festival.kind === 'show' ? 'Nobody has rated this show yet. Were you there? Rate it on your stub.' : 'Nobody has rated a show from this festival yet. Pick the artists you saw on your stub, then rate them.'}</SheetEmpty>
      ) : (
        <ol className="feed-list festival-rating-list">
          {posts.map((post) => <li key={post.id}><PostCard post={post} onOpen={(compose) => onOpenPost(post.id, compose)} /></li>)}
        </ol>
      )}
      {failed && <Notice>Couldn’t load more. Please try again.</Notice>}
      {more.next && <div className="feed-more"><button className="glass feed-more-button" onClick={loadMore} disabled={loading}>{loading ? 'Loading…' : 'Show more'}</button></div>}
    </section>
  );
}
