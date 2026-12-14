// What both platforms share: FileMaker's object types, how XML tells which type it holds, and the
// options for writing XML text.

/**
 * FileMaker's object types, and the four-character code of the clipboard format each one is
 * pasted in, in the order the clipboard is searched for them. On Windows the format is "Mac-" and
 * the code; on macOS it is the pasteboard type "CorePasteboardFlavorType 0x" and the code in
 * hex, which AppleScript calls «class code». Themes have no code here. On Windows, FileMaker Pro
 * 19 and 20.3 copy them as the bare "Mac-", and 21.1 and 26.1 as "Mac-XMTH":
 * win32-fm-clipboard.js reads either and writes both. On macOS, FileMaker Pro 21.1.1 and 26.1.1
 * copy them as the code XMTH, and FmClipTools uses the pasteboard type dyn.agk8u:
 * darwin-fm-clipboard.js reads both and writes XMTH.
 *
 * A folder (Group) is pasted in the script format, or in the custom function format if it holds
 * custom functions: see objectTypeOf. Group comes last, so those formats are reported as Script
 * and CustomFunction.
 */
export const FM_TYPES = Object.freeze([
	{ code: 'XMTB', type: 'BaseTable' },
	{ code: 'XMFN', type: 'CustomFunction' },
	{ code: 'XMFD', type: 'Field' },
	{ code: 'XML2', type: 'Layout' },
	{ code: 'XMSS', type: 'Step' },
	{ code: 'XMSC', type: 'Script' },
	{ code: '', type: 'Theme' },
	{ code: 'XMVL', type: 'ValueList' },
	{ code: 'XMSC', type: 'Group' },
	{ code: 'XMFN', type: 'Group' },
].map(Object.freeze));

const INDENT_CHARS = { tab: '\t', space: ' ', cr: '\r', lf: '\n' };

/**
 * Checks convertFromFMClipboard's options, and returns what to indent each level with, or null
 * not to indent.
 */
export function indentFromOptions({ prettyPrint = false, indentChar = 'tab', indentation = 1 } = {}) {
	if (!Object.hasOwn(INDENT_CHARS, indentChar)) {
		throw new Error('indentChar must be tab, space, cr or lf.');
	}
	if (!Number.isInteger(indentation) || indentation < 0) {
		throw new Error('indentation must be a whole number, 0 or more.');
	}
	return prettyPrint ? INDENT_CHARS[indentChar].repeat(indentation) : null;
}

/**
 * The entry of FM_TYPES for the objects in a tree from parseXml. The type comes from the first
 * element inside fmxmlsnippet. source names the XML in error messages, such as "The clipboard
 * text". Throws if it isn't FileMaker XML of a supported type.
 */
export function objectTypeOf(document, source) {
	const type = firstObjectType(document);
	if (!type) {
		throw new Error(`${source} is not FileMaker XML: there are no objects inside an fmxmlsnippet element.`);
	}
	const code = type === 'Group' ? groupCode(document) : undefined;
	const entry = FM_TYPES.find((candidate) => candidate.type === type && (code === undefined || candidate.code === code));
	if (!entry) {
		throw new Error(`FileMaker objects of type ${type} are not supported.`);
	}
	return entry;
}

// The local name of the first element inside the root element, if the root is FileMaker's
// <fmxmlsnippet type="FMObjectList"> or <fmxmlsnippet type="LayoutObjectList">, without a namespace.
function firstObjectType(document) {
	const root = document.children.find((node) => node.kind === 'element');
	const attribute = (name) => (root.attributes.find(([key]) => key === name) || [])[1];
	if (root.name !== 'fmxmlsnippet' || attribute('xmlns')
		|| !['FMObjectList', 'LayoutObjectList'].includes(attribute('type'))) {
		return null;
	}
	const first = root.children.find((node) => node.kind === 'element');
	return first ? localName(first) : null;
}

// The code for XML whose first object is a folder (Group). Folders hold scripts or custom
// functions, which FileMaker pastes in different formats. As in FmClipTools 4.1.6, the first object
// that isn't a folder decides: custom functions go in the custom function format, and anything
// else in the script format. FmClipTools looks only at the first element at each level, and refuses
// a folder with nothing but folders in it. This looks at every object, in order, going into each
// folder, and uses the script format if there are only folders, as Convert-FMClip.ps1 does.
function groupCode(document) {
	const root = document.children.find((node) => node.kind === 'element');
	const firstNonGroup = (nodes) => {
		for (const node of nodes) {
			if (node.kind !== 'element') {
				continue;
			}
			if (localName(node) !== 'Group') {
				return node;
			}
			const found = firstNonGroup(node.children);
			if (found) {
				return found;
			}
		}
		return null;
	};
	const first = firstNonGroup(root.children);
	return first && localName(first) === 'CustomFunction' ? 'XMFN' : 'XMSC';
}

function localName(element) {
	return element.name.slice(element.name.indexOf(':') + 1);
}
