/** Scroll scene rendering shared by the portfolio and the intro editor. */
'use strict';

const IntroScene = (() => {
  function applyTextStyle(el, obj) {
    const s = obj.style || {};
    el.style.fontFamily = s.fontFamily || 'Noto Sans KR';
    el.style.fontSize = (s.fontSize || 32) + 'px';
    el.style.fontWeight = s.fontWeight || '400';
    el.style.fontStyle = s.fontStyle || 'normal';
    el.style.textDecoration = s.textDecoration || 'none';
    el.style.color = s.color || '#ffffff';
    el.style.lineHeight = s.lineHeight != null ? s.lineHeight : 1.4;
    el.style.letterSpacing = (s.letterSpacing || 0) + 'px';
    el.style.textAlign = s.textAlign || 'left';
    if (obj.w) el.style.width = obj.w + 'px';
  }

  function applyShapeStyle(el, obj) {
    const w = obj.w || 240;
    const h = obj.h || (obj.shape === 'line' ? (obj.strokeWidth || 2) : 160);

    el.style.width  = w + 'px';
    el.style.height = h + 'px';

    if (obj.shape === 'line') {
      // 선: 가는 막대. 높이 = strokeWidth, 배경 = stroke 색
      el.style.backgroundColor = obj.stroke || '#ffffff';
      el.style.border        = 'none';
      el.style.borderRadius  = '0';
      el.style.height        = Math.max(1, obj.strokeWidth || 2) + 'px';
    } else {
      // rect / ellipse
      el.style.backgroundColor = obj.fill || '#3b82f6';
      const sw = obj.strokeWidth || 0;
      el.style.border       = sw > 0 ? `${sw}px solid ${obj.stroke || '#ffffff'}` : 'none';
      if (obj.shape === 'ellipse') {
        el.style.borderRadius = '50%';
      } else {
        // rect: radius(px)
        el.style.borderRadius = (obj.radius || 0) + 'px';
      }
    }
  }

  /**
   * 도형 내부 텍스트 span 에 폰트 스타일 적용
   */
  function applyShapeTextStyle(textSpan, obj) {
    const s = obj.style || {};
    textSpan.style.fontFamily      = s.fontFamily    || 'Noto Sans KR';
    textSpan.style.fontSize        = (s.fontSize     || 16) + 'px';
    textSpan.style.fontWeight      = s.fontWeight    || '400';
    textSpan.style.fontStyle       = s.fontStyle     || 'normal';
    textSpan.style.textDecoration  = s.textDecoration|| 'none';
    textSpan.style.color           = s.color         || '#ffffff';
    textSpan.style.lineHeight      = s.lineHeight  != null ? s.lineHeight : 1.4;
    textSpan.style.letterSpacing   = (s.letterSpacing || 0) + 'px';
    textSpan.style.textAlign       = s.textAlign     || 'center';
    textSpan.style.width           = '100%';
  }

  /** 객체의 x, y, rotation, opacity, z 를 DOM 에 적용 */
  function applyObjPosition(el, obj) {
    el.style.left = obj.x + 'px';
    el.style.top = obj.y + 'px';
    el.style.zIndex = obj.z;
    el.style.opacity = obj.opacity != null ? obj.opacity : 1;
    if (obj.rotation) {
      el.style.transform = `rotate(${obj.rotation}deg)`;
    } else {
      el.style.transform = '';
    }
  }

  function createLayer(object, imageSource = source => source) {
    const { type } = object;
    if (type !== 'text' && type !== 'image' && type !== 'shape') return null;
    const element = document.createElement('div');
    element.className = 'obj-el obj-' + (type === 'image' ? 'image-wrap' : type);
    element.dataset.objId = object.id;

    if (type === 'text') {
      applyTextStyle(element, object);
      element.textContent = object.text || '';
    } else if (type === 'image') {
      element.style.width = (object.w || 200) + 'px';
      element.style.height = (object.h || 150) + 'px';
      element.style.overflow = 'hidden';
      const image = document.createElement('img');
      image.className = 'obj-image';
      image.alt = typeof object.alt === 'string' ? object.alt : '';
      image.draggable = false;
      const source = imageSource(object.src);
      if (source) image.src = source;
      element.appendChild(image);
    } else {
      applyShapeStyle(element, object);
      if (object.shape !== 'line') {
        const text = document.createElement('span');
        text.className = 'shape-inner-text';
        text.textContent = object.text || '';
        applyShapeTextStyle(text, object);
        element.appendChild(text);
      }
    }

    applyObjPosition(element, object);
    return element;
  }

  function readFrames(object) {
    const scroll = object.scroll;
    if (scroll?.version !== 1 || !Array.isArray(scroll.keyframes)) return [];
    const byPosition = new Map();
    for (const frame of scroll.keyframes) {
      if (!frame || !Number.isInteger(frame.at) || frame.at < 0 || frame.at > 100 ||
          !Number.isFinite(frame.x) || !Number.isFinite(frame.y) ||
          !Number.isFinite(frame.rotation) || !Number.isFinite(frame.opacity) ||
          frame.opacity < 0 || frame.opacity > 1) continue;
      byPosition.set(frame.at, frame);
    }
    return [...byPosition.values()].sort((a, b) => a.at - b.at);
  }

  function sampleAt(object, keyframes, progress) {
    let left = { at: 0, x: 0, y: 0, rotation: 0, opacity: object.opacity ?? 1 };
    for (const right of keyframes) {
      if (right.at <= progress) {
        left = right;
        continue;
      }
      const part = (progress - left.at) / (right.at - left.at);
      const blend = key => left[key] + (right[key] - left[key]) * part;
      return { x: blend('x'), y: blend('y'), rotation: blend('rotation'), opacity: blend('opacity') };
    }
    return left;
  }

  function applySample(element, object, sample) {
    applyObjPosition(element, {
      x: object.x + sample.x,
      y: object.y + sample.y,
      rotation: (object.rotation || 0) + sample.rotation,
      opacity: sample.opacity,
      z: object.z
    });
  }

  function mount(canvas, scene, imageSource) {
    const { width, height, bg } = scene.canvas;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    canvas.style.backgroundColor = bg;
    const animated = [];
    const fragment = document.createDocumentFragment();
    const objects = [...scene.objects].sort((a, b) => a.z - b.z);
    for (const object of objects) {
      const element = createLayer(object, imageSource);
      if (!element) continue;
      fragment.appendChild(element);
      const frames = readFrames(object);
      if (frames.length) animated.push({ object, element, frames });
    }
    canvas.replaceChildren(fragment);

    return {
      animated: animated.length > 0,
      fit(viewport, padding = 0) {
        const scale = Math.min((viewport.clientWidth - padding * 2) / width,
                               (viewport.clientHeight - padding * 2) / height);
        if (!(scale > 0 && Number.isFinite(scale))) return;
        canvas.style.left = (viewport.clientWidth - width * scale) / 2 + 'px';
        canvas.style.top = (viewport.clientHeight - height * scale) / 2 + 'px';
        canvas.style.transform = 'scale(' + scale + ')';
      },
      seek(progress) {
        const at = Math.max(0, Math.min(100, progress));
        for (const { object, element, frames } of animated) {
          const sample = sampleAt(object, frames, at);
          applySample(element, object, sample);
        }
      }
    };
  }

  return { createLayer, applyTextStyle, applyShapeStyle, applyShapeTextStyle,
           applyObjPosition, applySample, readFrames, sampleAt, mount };
})();
