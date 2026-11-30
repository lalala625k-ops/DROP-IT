import React from 'react';
import type { Card } from '../../types';
import { imageSourceTitle, imageSourceLabel } from '../../hooks/useImageSourceMetadata';
import { ImageSourceStatus } from './ImageSourceFooter';
import { LocalFileIcon } from '../LocalFileIcon';
import { SiteLogo } from '../SiteLogo';
import { imageCardFooterHeight, LINK_CARD_FOOTER_HEIGHT } from '../../utils/cardLayout';
import { cardAttribution } from '../../utils/linkCardDetail';
import { StableImage } from './StableImage';

interface MediaCardProps {
  card: Card;
  imageSrc: string;
  fallbackImageSrc?: string;
  isSelected: boolean;
  crispRender: boolean;
  sourceTitlePending?: boolean;
  placeholder?: React.ReactNode;
  onImageLoad: (event: React.SyntheticEvent<HTMLImageElement>) => void;
  onImageError: () => void;
  onWebLinkClick: (event: React.MouseEvent) => void;
  onDescriptionHoverStart?: () => void;
  onDescriptionHoverEnd?: () => void;
  handoffPending?: boolean;
  imageItemNumber?: number;
  imageItemCount?: number;
}

function MediaCardFooter({ card, isSelected, onWebLinkClick, sourceTitlePending, onDescriptionHoverStart, onDescriptionHoverEnd,
  imageItemNumber = 1, imageItemCount = 1 }: Pick<MediaCardProps,
  'card' | 'isSelected' | 'onWebLinkClick' | 'sourceTitlePending' | 'onDescriptionHoverStart' | 'onDescriptionHoverEnd' | 'imageItemNumber' | 'imageItemCount'>) {
  const imageOnly = card.type === 'image';
  const title = imageOnly
    ? (card.url ? imageSourceLabel(card.title, card.url) : card.title || card.fileSource?.name || '图片')
    : imageSourceTitle(card.title, card.url);
  const source = cardAttribution(card);
  const clickable = isSelected && !!(card.url || card.fileSource);
  return (
    <div className="flex h-full w-full flex-col justify-center gap-[1px] overflow-hidden bg-white px-[5px] text-ink" data-web-footer data-link-card-footer
      data-card-detail-trigger onMouseEnter={onDescriptionHoverStart} onMouseLeave={onDescriptionHoverEnd}
      data-image-source={imageOnly && !!(card.url || card.fileSource) ? true : undefined}>
      <button type="button" onClick={onWebLinkClick} onDoubleClick={(event) => event.stopPropagation()}
        aria-label={title} title={title} data-source-open={card.fileSource ? true : undefined}
        className={`flex h-[15px] w-full min-w-0 items-center text-left text-[12.5px] font-bold leading-[14px] tracking-[-0.025em] ${clickable ? 'cursor-pointer hover:underline' : 'cursor-default'}`}>
        <span className="min-w-0 truncate">{title}</span>
      </button>
      <button type="button" onClick={onWebLinkClick} onDoubleClick={(event) => event.stopPropagation()}
        aria-label={source}
        className={`flex h-[13px] w-full min-w-0 items-center gap-[4px] text-left text-[9px] leading-[11px] text-ink/65 ${clickable ? 'cursor-pointer hover:underline' : 'cursor-default'}`}>
        {card.fileSource ? <LocalFileIcon path={card.fileSource.path} className="h-[11px] w-[11px] shrink-0" />
          : sourceTitlePending ? <ImageSourceStatus card={card} pending />
            : <SiteLogo url={card.url} favicon={card.favicon} className="h-[11px] w-[11px] shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{source}</span>
        {imageOnly && <span className="shrink-0 text-[8px] text-ink/45">{imageItemNumber} / {imageItemCount}</span>}
      </button>
    </div>
  );
}

export const MediaCard: React.FC<MediaCardProps> = ({
  card, imageSrc, fallbackImageSrc, isSelected, crispRender, onImageLoad, onImageError, onWebLinkClick,
  sourceTitlePending, placeholder, onDescriptionHoverStart, onDescriptionHoverEnd, handoffPending = false,
  imageItemNumber, imageItemCount,
}) => {
  const imageOnly = card.type === 'image';
  const footerPixelHeight = imageOnly ? imageCardFooterHeight(card) : LINK_CARD_FOOTER_HEIGHT;

  return (
    <div className="relative isolate h-full w-full overflow-hidden rounded-[4px] bg-paper text-ink"
      style={handoffPending ? { backgroundColor: 'transparent' } : undefined} data-media-card>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 rounded-t-[inherit] [container-type:size]"
        onLoadCapture={({ target }) => {
          // Size each decoded image to its own pixel bounds, including the thumbnail during promotion.
          if (target instanceof HTMLImageElement && target.naturalWidth && target.naturalHeight) {
            target.style.setProperty('--cover-ratio', String(target.naturalWidth / target.naturalHeight));
          }
        }}
        style={{ bottom: footerPixelHeight }}>
        {placeholder || (imageSrc && (
          <StableImage src={imageSrc} fallbackSrc={fallbackImageSrc} alt={card.title || (imageOnly ? 'Image' : 'Web preview')}
            className="pointer-events-none absolute left-1/2 top-0 h-auto max-h-full max-w-full w-[min(100%,calc(100cqh*var(--cover-ratio)))] -translate-x-1/2 rounded-[4px] object-contain object-top shadow-[0_3px_9px_-2px_rgba(0,0,0,0.24)]"
            referrerPolicy="no-referrer" draggable={false}
            loading={crispRender ? 'eager' : 'lazy'} decoding="async"
            fetchPriority={crispRender ? 'high' : 'auto'}
            onLoad={onImageLoad} onError={onImageError} />
        ))}
      </div>
      {footerPixelHeight > 0 && <div className="absolute bottom-0 left-0 w-full" style={{ height: footerPixelHeight }}>
        <MediaCardFooter card={card} isSelected={isSelected} onWebLinkClick={onWebLinkClick} sourceTitlePending={sourceTitlePending}
          imageItemNumber={imageItemNumber} imageItemCount={imageItemCount}
          onDescriptionHoverStart={onDescriptionHoverStart} onDescriptionHoverEnd={onDescriptionHoverEnd} />
      </div>}
    </div>
  );
};
