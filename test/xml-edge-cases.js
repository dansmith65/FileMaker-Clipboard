// XML that tests how text is parsed and written, for compare-with-powershell.js.
// Each case is run through Convert-FMClip.ps1's XML functions and through src/xml.js, and the results must match.
// Cases whose XML is invalid must fail in both.

const step = (inner) => `<fmxmlsnippet type="FMObjectList">${inner}</fmxmlsnippet>`;

export default [
	{ name: 'self-closing step', xml: step('<Step enable="True" id="89" name="# (comment)"/>') },
	{ name: 'indented with CRLF', xml: '<fmxmlsnippet type="FMObjectList">\r\n\t<Step enable="True" id="89" name="# (comment)"/>\r\n</fmxmlsnippet>\r\n' },
	{ name: 'indented with LF and spaces', xml: '<fmxmlsnippet type="FMObjectList">\n  <Step enable="True" id="89" name="# (comment)">\n    <Text>a</Text>\n  </Step>\n</fmxmlsnippet>' },
	{ name: 'empty element with end tag', xml: step('<Step><Text></Text></Step>') },
	{ name: 'comment text with CR', xml: step('<Step><Text>line 1\rline 2</Text></Step>') },
	{ name: 'comment text with CRLF', xml: step('<Step><Text>line 1\r\nline 2</Text></Step>') },
	{ name: 'comment text with LF', xml: step('<Step><Text>line 1\nline 2</Text></Step>') },
	{ name: 'comment text with &#13;', xml: step('<Step><Text>line 1&#13;line 2</Text></Step>') },
	{ name: 'comment text with &#xD;&#xA;', xml: step('<Step><Text>line 1&#xD;&#xA;line 2</Text></Step>') },
	{ name: 'text that is only &#13;', xml: step('<Step><Text>&#13;</Text></Step>') },
	{ name: 'text that is only &#32;', xml: step('<Step><Text>&#32;</Text></Step>') },
	{ name: 'text that is only spaces', xml: step('<Step><Text>   </Text></Step>') },
	{ name: 'spaces around &#32;', xml: step('<Step><Text> &#32; </Text></Step>') },
	{ name: 'emoji before whitespace', xml: step('<Step><Name>😀😀😀😀😀😀😀😀😀</Name><Text>&#32;</Text>\r\n<Next/></Step>') },
	{ name: 'xml:space preserve', xml: step('<Step xml:space="preserve"><Text>  </Text>\r\n  <Name>x</Name></Step>') },
	{ name: 'CDATA with CRLF and tabs', xml: step('<Step><Calculation><![CDATA[Let ( [\r\n\t~a = 1 ;\r\n\t~b = "¶" ] ;\r\n\t~a & ~b )]]></Calculation></Step>') },
	{ name: 'CDATA with only whitespace', xml: step('<Step><Calculation><![CDATA[  ]]></Calculation></Step>') },
	{ name: 'attribute with line breaks and tab', xml: step('<Step name="a\r\nb\tc\nd\re"/>') },
	{ name: 'attribute with character references', xml: step('<Step name="a&#13;&#10;b&#9;c"/>') },
	{ name: 'attribute with quotes and markup', xml: step('<Step name=\'say "hi" &amp; &lt;b&gt; it&apos;s\'/>') },
	{ name: 'text with markup characters', xml: step('<Step><Text>a &amp; b &lt; c &gt; d " e \' f ]]&gt; g</Text></Step>') },
	{ name: 'pilcrow, emoji and other characters', xml: step('<Step name="¶ é 中 😀"><Text>¶ é 中 😀 &#x1F600;</Text></Step>') },
	{ name: 'NEL and line separator', xml: step('<Step name="a\u0085b c"><Text>a\u0085b c</Text></Step>') },
	{ name: 'non-breaking space only', xml: step('<Step><Text> </Text></Step>') },
	{ name: 'mixed content: text then element', xml: step('<Step><Text>before<b>bold</b>after</Text><Next/></Step>') },
	{ name: 'mixed content: element then text', xml: step('<Step><Text><b><i/></b>after</Text></Step>') },
	{ name: 'mixed content: CDATA beside element', xml: step('<Step><Calc><![CDATA[x]]><Inner><Deep/></Inner></Calc></Step>') },
	{ name: 'XML declaration', xml: '<?xml version="1.0" encoding="UTF-8"?>\r\n' + step('<Step/>') },
	{ name: 'XML declaration with single quotes and standalone', xml: '<?xml version=\'1.0\'   standalone=\'yes\'?>' + step('<Step/>') },
	{ name: 'comments everywhere', xml: '<!-- before -->' + step('<!-- first --><Step><!-- inside --></Step><!-- last -->') + '<!-- after -->' },
	{ name: 'comment with line breaks', xml: step('<!-- line 1\r\nline 2\rline 3 --><Step/>') },
	{ name: 'processing instructions', xml: step('<?target data here ?><Step><?empty?></Step>') },
	{ name: 'namespaces', xml: '<fmxmlsnippet type="FMObjectList" xmlns:x="urn:x"><x:Step x:id="1"/></fmxmlsnippet>' },
	{ name: 'leading and trailing whitespace', xml: '\r\n  ' + step('<Step/>') + '\r\n\r\n' },
	{ name: 'byte order mark', xml: '﻿' + step('<Step/>') },
	{ name: 'deep nesting', xml: step('<A><B><C><D><E/></D></C></B></A>') },

	{ name: 'invalid: unclosed element', xml: step('<Step>') },
	{ name: 'invalid: mismatched end tag', xml: step('<Step></Name>') },
	{ name: 'invalid: bare ampersand', xml: step('<Step name="a & b"/>') },
	{ name: 'invalid: HTML entity', xml: step('<Step><Text>&nbsp;</Text></Step>') },
	{ name: 'invalid: two root elements', xml: step('<Step/>') + step('<Step/>') },
	{ name: 'invalid: no root element', xml: '<!-- nothing -->' },
	{ name: 'invalid: text after root', xml: step('<Step/>') + 'junk' },
	{ name: 'invalid: not XML', xml: 'Set Variable [ $x ; Value: 1 ]' },
	{ name: 'invalid: empty', xml: '' },
	{ name: 'invalid: declaration after whitespace', xml: '  <?xml version="1.0"?>' + step('<Step/>') },
];
