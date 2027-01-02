// A box for HTML made by the shared helpers (task rows with their swipe layers, the glance line, the timeline).
// Preact owns the box; morph.js keeps the inside current, so rows are changed in place and never rebuilt (scroll, focus and animations stay).
import { h, Component } from 'preact';
import { morphHTML } from './morph.js';

export class Html extends Component {
  componentDidMount() { morphHTML(this.base, this.props.html); }
  componentDidUpdate() { morphHTML(this.base, this.props.html); }
  shouldComponentUpdate() { return true; }
  render({ tag = 'div', html, ...rest }) { return h(tag, { class: tag === 'div' ? 'leaf' : undefined, ...rest }); }
}
