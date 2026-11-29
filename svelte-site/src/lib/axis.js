import * as d3 from 'd3';

/**
 * Attachment for an axis <g>: `<g class="axis" {@attach axis(gen)}>`, where gen is
 * `(selection) => selection.call(d3.axisBottom(x)…)`. Re-runs whenever gen changes.
 * This is the only place the page hands a DOM node to a D3 selection.
 */
export const axis = (gen) => (node) => {
	d3.select(node).call(gen);
};

/**
 * The charts' axis: short outward ticks and the axis line, with no gridlines across the plot (the
 * site's charts are gridline-free). `size` (the plot's width or height) is kept so callers didn't
 * change, but is no longer used.
 */
// eslint-disable-next-line no-unused-vars
export const gridAxis = (axisFn, size) => (g) => g.call(axisFn.tickSize(4).tickSizeOuter(0));
