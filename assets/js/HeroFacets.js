/**
 * @file Hero SVG facet animation.
 * @author Eneko Sanz <contact@eneko.me>
 * @copyright 2020–2026 Eneko Sanz
 * @license MIT
 */
const desktopQuery = '(min-width: 801px) and (min-height: 501px)';
const reduceMotionQuery = '(prefers-reduced-motion: reduce)';

/**
 * Drifts the shared vertices of the hero SVG mesh.
 *
 * @final
 */
export class HeroFacets {
  /**
   * Wires the facet SVG when it is present.
   */
  constructor() {
    this.svg = document.querySelector('header .hero-facets');
    if (!this.svg) return;

    this.fullPolygons = Array.from(
      this.svg.querySelectorAll('.hero-facets-full polygon')
    );
    this.fullPolygonIds = this.fullPolygons.map(polygon =>
      polygon.getAttribute('data-vertices').split(' ')
    );
    this.simplePolygons = Array.from(
      this.svg.querySelectorAll('.hero-facets-simple polygon')
    );
    this.simplePolygonIds = this.simplePolygons.map(polygon =>
      polygon.getAttribute('data-vertices').split(' ')
    );

    this.desktopQuery = window.matchMedia(desktopQuery);
    this.reduceMotionQuery = window.matchMedia(reduceMotionQuery);

    this.frame = 0;
    this.running = false;

    // Interior vertices drift; border vertices stay pinned so the mesh
    // keeps covering the header while neighbouring planes stay joined.
    this.vertices = {
      tl: { x: 0, y: 0 },
      tr: { x: 2400, y: 0 },
      br: { x: 2400, y: 1600 },
      bl: { x: 0, y: 1600 },
      brightLeft: {
        x: 862, y: 0,
        ax: 72, ay: 0,
        px: 0.9, py: 0,
        tx: 6.5, ty: 6.5
      },
      brightRight: {
        x: 1952, y: 0,
        ax: 70, ay: 0,
        px: 2.1, py: 0,
        tx: 5.6, ty: 5.6
      },
      topRight: { x: 2036, y: 0 },
      l228: { x: 0, y: 228 },
      l571: { x: 0, y: 571 },
      l800: { x: 0, y: 800 },
      l943: { x: 0, y: 943 },
      r61: { x: 2400, y: 61 },
      r890: { x: 2400, y: 890 },
      r1457: { x: 2400, y: 1457 },
      junction: {
        x: 350, y: 656,
        ax: 112, ay: 82,
        px: 0.4, py: 1.7,
        tx: 5.5, ty: 5
      },
      tip: {
        x: 1239, y: 1020,
        ax: 136, ay: 90,
        px: 1.8, py: 0.6,
        tx: 5.2, ty: 4.4
      },
      peak: {
        x: 2095, y: 835,
        ax: 98, ay: 76,
        px: 2.6, py: 1.2,
        tx: 4.4, ty: 5.2
      }
    };

    this.onChange = this.onChange.bind(this);
    this.tick = this.tick.bind(this);
    this.desktopQuery.addEventListener('change', this.onChange);
    this.reduceMotionQuery.addEventListener('change', this.onChange);
    document.addEventListener('visibilitychange', this.onChange);
    this.onChange();
  }

  /**
   * Starts or stops the drift when viewport or motion settings change.
   */
  onChange() {
    const shouldRun = !this.reduceMotionQuery.matches && !document.hidden;

    if (shouldRun) {
      this.start();
    } else {
      this.stop();
      this.paint(0);
    }
  }

  /**
   * Starts the animation loop.
   */
  start() {
    if (this.running) return;
    this.running = true;
    this.frame = window.requestAnimationFrame(this.tick);
  }

  /**
   * Stops the animation loop.
   */
  stop() {
    this.running = false;
    if (this.frame) {
      window.cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  /**
   * Paints the vertices and schedules the next tick.
   *
   * @param {number} now Timestamp from requestAnimationFrame.
   */
  tick(now) {
    if (!this.running) return;
    this.paint(now / 1000);
    this.frame = window.requestAnimationFrame(this.tick);
  }

  /**
   * Writes the current vertex positions into the SVG polygons.
   *
   * @param {number} time Elapsed seconds, zero restores the resting mesh.
   */
  paint(time) {
    const points = {};
    Object.keys(this.vertices).forEach(id => {
      const vertex = this.vertices[id];
      if (!time || vertex.ax == null) {
        points[id] = vertex.x + ',' + vertex.y;
        return;
      }
      const x = vertex.x + vertex.ax * Math.sin(time / vertex.tx + vertex.px);
      const y = vertex.y + vertex.ay * Math.cos(time / vertex.ty + vertex.py);
      points[id] = x.toFixed(2) + ',' + y.toFixed(2);
    });

    const desktop = this.desktopQuery.matches;
    const polygons = desktop ? this.fullPolygons : this.simplePolygons;
    const polygonIds = desktop ? this.fullPolygonIds : this.simplePolygonIds;

    polygons.forEach((polygon, index) => {
      const ids = polygonIds[index];
      polygon.setAttribute('points', ids.map(id => points[id]).join(' '));
    });
  }
}
