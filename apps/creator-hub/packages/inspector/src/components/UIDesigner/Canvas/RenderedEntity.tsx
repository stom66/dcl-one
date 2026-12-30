import React from 'react';

import { useAssetUrl } from '../../../hooks/useAssetUrl';
import type { RenderedChild, RenderedEntity } from '../../../lib/logic/ui-preview';
import type { UINode } from '../shared/tree-model';
import { useSceneFont } from '../shared/useSceneFont';
import { nodeStyle, textAlignStyle, textureStyle } from './node-style';
import { renderTextMarkup } from './text-markup';

import './RenderedEntity.css';

type Color = { r: number; g: number; b: number; a?: number };
type Slices = { top: number; right: number; bottom: number; left: number };

interface Background {
  color?: Color;
  texture?: { tex?: { $case: string; texture?: { src?: string } } };
  textureMode?: number;
  textureSlices?: Slices;
  uvs?: number[];
}

interface Text {
  value?: string;
  color?: Color;
  fontSize?: number;
  font?: number;
  fontSrc?: string;
  textAlign?: number;
  textWrap?: number;
  outlineWidth?: number;
  outlineColor?: Color;
}

const NINE_SLICES = 0;
const NO_WRAP = 1;
const FONT_FAMILY = ['sans-serif', 'serif', 'monospace'];
const DEFAULT_FONT_SIZE = 10;
const DEFAULT_ALIGN = 4;

const css = (c: Color, alpha = c.a ?? 1): string =>
  `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;

const isWhite = (c: Color | undefined): boolean => !c || (c.r >= 1 && c.g >= 1 && c.b >= 1);

/** The client multiplies a texture by the background's colour: icons are white pictures it tints. */
function pictureStyle(url: string, background: Background): React.CSSProperties {
  const { color, textureMode, textureSlices, uvs } = background;
  const opacity = color?.a ?? 1;
  if (textureMode === NINE_SLICES && textureSlices) {
    const { top, right, bottom, left } = textureSlices;
    const slice = [top, right, bottom, left].map(s => `${s * 100}%`).join(' ');
    return {
      opacity,
      border: '0 solid transparent',
      borderImage: `${textureStyle(url, undefined, undefined).backgroundImage} ${slice} fill / auto stretch`,
    };
  }
  const flipped = !!uvs && uvs.length >= 8;
  const flipX = flipped && uvs[0] > uvs[4];
  const flipY = flipped && uvs[1] > uvs[3];
  const style: React.CSSProperties = {
    ...textureStyle(url, textureMode, uvs),
    opacity,
    ...(flipX || flipY ? { transform: `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})` } : {}),
  };
  if (isWhite(color)) return style;
  return {
    ...style,
    backgroundColor: css(color!, 1),
    backgroundBlendMode: 'multiply',
    maskImage: style.backgroundImage,
    maskSize: style.backgroundSize,
    maskPosition: style.backgroundPosition,
    maskRepeat: 'no-repeat',
  };
}

const textureSrc = (background: Background | undefined): string | undefined => {
  const tex = background?.texture?.tex;
  return tex?.$case === 'texture' ? tex.texture?.src || undefined : undefined;
};

/** The box of an entity: its layout and fill, without its picture or text. */
export function renderedBoxStyle(entity: RenderedEntity): React.CSSProperties {
  const background = entity.uiBackground as Background | undefined;
  const style = nodeStyle({
    type: 'UiEntity',
    uiTransform: entity.uiTransform,
    uiBackground: textureSrc(background) ? undefined : background,
  } as UINode);
  const text = entity.uiText as Text | undefined;
  if (!text || entity.children.length > 0) return style;
  return { ...style, flexDirection: 'row', ...textAlignStyle(text.textAlign ?? DEFAULT_ALIGN) };
}

const RenderedText: React.FC<{ text: Text; over: boolean }> = ({ text, over }) => {
  const family = useSceneFont(text.fontSrc);
  if (!text.value) return null;
  const outline = text.outlineWidth
    ? {
        WebkitTextStroke: `${text.outlineWidth}px ${css(text.outlineColor ?? { r: 0, g: 0, b: 0 })}`,
      }
    : {};
  const span = (
    <span
      className="ui-designer-rendered-text"
      style={{
        color: css(text.color ?? { r: 1, g: 1, b: 1 }),
        fontSize: text.fontSize ?? DEFAULT_FONT_SIZE,
        fontFamily: family ?? FONT_FAMILY[text.font ?? 0],
        whiteSpace: text.textWrap === NO_WRAP ? 'pre' : 'pre-wrap',
        textAlign: textAlignStyle(text.textAlign ?? DEFAULT_ALIGN).textAlign,
        // An icon font not loaded yet would show boxes.
        visibility: text.fontSrc && !family && text.value.length <= 2 ? 'hidden' : undefined,
        ...outline,
      }}
    >
      {renderTextMarkup(text.value)}
    </span>
  );
  // Text fills its entity, whatever else is laid out in it.
  return over ? (
    <span
      className="ui-designer-rendered-fill"
      style={{ display: 'flex', ...textAlignStyle(text.textAlign ?? DEFAULT_ALIGN) }}
    >
      {span}
    </span>
  ) : (
    span
  );
};

/** What is inside an entity a component drew: its picture, its text and the entities in it. */
export const RenderedContents: React.FC<{
  entity: RenderedEntity;
  /** Draws the node a component left a place for. */
  renderRef?: (id: number) => React.ReactNode;
}> = ({ entity, renderRef }) => {
  const background = entity.uiBackground as Background | undefined;
  const url = useAssetUrl(textureSrc(background));
  const text = entity.uiText as Text | undefined;
  const input = entity.uiInput as { value?: string; placeholder?: string } | undefined;
  const dropdown = entity.uiDropdown as
    | { options?: string[]; selectedIndex?: number; emptyLabel?: string }
    | undefined;
  return (
    <>
      {url && background ? (
        <span
          className="ui-designer-rendered-fill"
          style={pictureStyle(url, background)}
        />
      ) : null}
      {text ? (
        <RenderedText
          text={text}
          over={entity.children.length > 0}
        />
      ) : null}
      {input ? (
        <span className="ui-designer-canvas-input">{input.value || input.placeholder}</span>
      ) : null}
      {dropdown ? (
        <span className="ui-designer-canvas-dropdown">
          <span className="ui-designer-canvas-dropdown-label">
            {dropdown.options?.[dropdown.selectedIndex ?? 0] ?? dropdown.emptyLabel ?? 'Select…'}
          </span>
          <span className="ui-designer-canvas-dropdown-chevron">▼</span>
        </span>
      ) : null}
      <RenderedChildren
        list={entity.children}
        renderRef={renderRef}
      />
    </>
  );
};

export const RenderedChildren: React.FC<{
  list: RenderedChild[];
  renderRef?: (id: number) => React.ReactNode;
}> = ({ list, renderRef }) => (
  <>
    {list.map((child, i) =>
      'ref' in child ? (
        <React.Fragment key={`ref-${child.ref}`}>{renderRef?.(child.ref)}</React.Fragment>
      ) : (
        <div
          key={i}
          className="ui-designer-rendered-entity"
          style={renderedBoxStyle(child)}
        >
          <RenderedContents
            entity={child}
            renderRef={renderRef}
          />
        </div>
      ),
    )}
  </>
);
