// Parses and writes XML text the way Convert-FMClip.ps1 does with .NET's XmlDocument and XmlWriter,
// so that both produce the same text. test/compare-with-powershell.js checks that they do.
//
// What .NET does, and so this does:
// - Parsing keeps line breaks as they are, in text, attributes and CDATA: XmlDocument.LoadXml
//   doesn't normalize them.
// - Text that is only whitespace is dropped, unless xml:space="preserve" applies. That is what
//   minifies indented XML. Whitespace written as a character reference, such as &#13;, is kept.
// - Writing puts a CR in text, and a CR, LF or tab in an attribute, as a character reference
//   (NewLineHandling.Entitize), so line breaks inside values survive a round trip.
// - Indenting puts each element, comment and processing instruction on its own line, except in
//   elements that contain text: their content is written as it is.
// - The text starts with an XML declaration: the document's own, or else
//   <?xml version="1.0" encoding="utf-16"?>, because .NET writes to a UTF-16 string.

import sax from 'sax';

const NEW_LINE = '\r\n';
const WHITESPACE_ONLY = /^[ \t\r\n]*$/;

/**
 * Parses XML text into a tree of plain objects. Throws if it isn't well-formed XML.
 * Source names the text in the error message, such as "The clipboard text".
 *
 * Nodes have a kind: element (name, attributes as [name, value] pairs, children, isEmpty for
 * <a/>), text, whitespace (kept by xml:space="preserve"), cdata, comment, pi (target, data) and
 * declaration (version, encoding, standalone).
 */
export function parseXml(xml, source) {
	const parser = sax.parser(true, { strictEntities: true });
	const document = { children: [] };
	const open = [];
	let pendingText = '';
	// Where the text being collected starts in xml: just after the last markup.
	let textStart = 0;
	let cdata = '';

	const fail = () => {
		throw new Error(`${source} is not valid XML (line ${parser.line + 1}, position ${parser.column}).`);
	};
	const current = () => open.at(-1) ?? document;
	const add = (node) => current().children.push(node);
	// Where the markup being reported starts in xml: sax counts the "<" in startTagPosition.
	const markupStart = () => parser.startTagPosition - 1;

	// Call when sax reports markup, before adding it. sax can report a run of text in pieces, so
	// they are joined here. The text is only whitespace if it has no character references.
	const flushText = () => {
		const value = pendingText;
		const raw = xml.slice(textStart, markupStart());
		pendingText = '';
		if (value === '' || open.length === 0) {
			// Outside the root element, sax only reports whitespace: anything else is an error.
			return;
		}
		if (!WHITESPACE_ONLY.test(value) || raw.includes('&')) {
			add({ kind: 'text', value });
		}
		else if (current().preserveSpace) {
			add({ kind: 'whitespace', value });
		}
	};
	// Call after adding markup, so the next text starts after it.
	const markupEnd = () => {
		textStart = parser.position;
	};

	parser.onerror = fail;
	parser.ontext = (value) => {
		pendingText += value;
	};
	parser.onopentag = (tag) => {
		flushText();
		if (open.length === 0 && document.children.some((node) => node.kind === 'element')) {
			fail(); // a second root element
		}
		const space = tag.attributes['xml:space'];
		const element = {
			kind: 'element',
			name: tag.name,
			attributes: Object.entries(tag.attributes),
			children: [],
			isEmpty: tag.isSelfClosing,
			preserveSpace: space === 'preserve' || (space !== 'default' && current().preserveSpace === true),
		};
		add(element);
		open.push(element);
		markupEnd();
	};
	parser.onclosetag = () => {
		flushText();
		open.pop();
		markupEnd();
	};
	parser.onopencdata = () => {
		flushText();
		cdata = '';
	};
	parser.oncdata = (value) => {
		cdata += value;
	};
	parser.onclosecdata = () => {
		add({ kind: 'cdata', value: cdata });
		markupEnd();
	};
	parser.oncomment = (value) => {
		flushText();
		add({ kind: 'comment', value });
		markupEnd();
	};
	parser.onprocessinginstruction = ({ name, body }) => {
		flushText();
		if (name !== 'xml') {
			add({ kind: 'pi', target: name, data: body });
		}
		else if (markupStart() === 0) {
			add({
				kind: 'declaration',
				version: declarationValue(body, 'version'),
				encoding: declarationValue(body, 'encoding'),
				standalone: declarationValue(body, 'standalone'),
			});
		}
		else {
			fail(); // the XML declaration must come first, even before whitespace
		}
		markupEnd();
	};
	parser.ondoctype = () => {
		// FileMaker never writes one, and a DTD could change how the rest is read.
		throw new Error(`${source} has a DOCTYPE declaration, which is not supported.`);
	};

	if (xml.startsWith('\uFEFF')) {
		fail(); // .NET doesn't skip a byte order mark in a string
	}
	parser.write(xml).close();
	if (!document.children.some((node) => node.kind === 'element')) {
		fail(); // no root element
	}
	return document;
}

/**
 * Writes a tree from parseXml as text. Without indentChars, the text is minified: nothing is
 * added between nodes. With them, it is indented one indentChars per level, with CRLF line breaks.
 */
export function formatXml(document, indentChars = '') {
	const indent = indentChars !== '';
	let text = '';
	// Where the last text ended. If it is text.length, nothing has been written since, and .NET
	// doesn't indent. It starts at 0, so nothing is indented before the first node.
	let textEnd = 0;
	let level = 0;
	// True in an element that contains text or CDATA. Elements inside it are mixed too.
	let mixed = false;
	const mixedStack = [];

	const indentHere = () => {
		if (indent && !mixed && textEnd !== text.length) {
			text += NEW_LINE + indentChars.repeat(level);
		}
	};
	const writeText = (value) => {
		mixed = true;
		text += value;
		textEnd = text.length;
	};

	const writeElement = (element) => {
		indentHere();
		const start = '<' + element.name + element.attributes
			.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`)
			.join('');
		if (element.isEmpty) {
			text += start + ' />';
			return;
		}
		mixedStack.push(mixed);
		level++;
		text += start + '>';
		// The root's content starts unmixed, even if whitespace was kept around it.
		mixed = level === 1 ? false : mixedStack.at(-1);
		const contentStart = text.length;
		for (const child of element.children) {
			writeNode(child);
		}
		level--;
		if (text.length !== contentStart) {
			indentHere();
		}
		mixed = mixedStack.pop();
		text += `</${element.name}>`;
	};

	const writeNode = (node) => {
		switch (node.kind) {
			case 'element':
				writeElement(node);
				break;
			case 'text':
			case 'whitespace':
				writeText(escapeText(node.value));
				break;
			case 'cdata':
				writeText(`<![CDATA[${node.value}]]>`);
				break;
			case 'comment':
				indentHere();
				text += `<!--${node.value}-->`;
				break;
			case 'pi':
				indentHere();
				text += node.data ? `<?${node.target} ${node.data}?>` : `<?${node.target}?>`;
				break;
			case 'declaration':
				indentHere();
				text += `<?xml version="${node.version}"`
					+ (node.encoding ? ` encoding="${node.encoding}"` : '')
					+ (node.standalone ? ` standalone="${node.standalone}"` : '')
					+ '?>';
				break;
			default:
				throw new Error(`Unknown XML node kind: ${node.kind}`);
		}
	};

	if (document.children[0].kind !== 'declaration') {
		text += '<?xml version="1.0" encoding="utf-16"?>';
	}
	for (const node of document.children) {
		writeNode(node);
	}
	return text;
}

function escapeText(value) {
	return value.replace(/[&<>\r]/g, (char) => TEXT_ENTITIES[char]);
}

function escapeAttribute(value) {
	return value.replace(/[&<>"\t\n\r]/g, (char) => ATTRIBUTE_ENTITIES[char]);
}

const TEXT_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\r': '&#xD;' };
const ATTRIBUTE_ENTITIES = { ...TEXT_ENTITIES, '"': '&quot;', '\t': '&#x9;', '\n': '&#xA;' };

function declarationValue(body, name) {
	const match = new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`).exec(body);
	return match ? match[2] : '';
}
