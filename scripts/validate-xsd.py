"""Validate exchange XML offline with the pinned Open Group XSDs (requires lxml)."""
import sys
from pathlib import Path
from lxml import etree
base=Path(__file__).resolve().parents[1]/'fixtures/schema'
class LocalResolver(etree.Resolver):
    def resolve(self,url,pubid,context):
        if url in ('http://www.w3.org/2001/xml.xsd','https://www.w3.org/2001/xml.xsd'):
            return self.resolve_filename(str(base/'xml.xsd'),context)
parser=etree.XMLParser(no_network=True,resolve_entities=False)
parser.resolvers.add(LocalResolver())
schema=etree.XMLSchema(etree.parse(str(base/'archimate3_Diagram.xsd'),parser))
for file in sys.argv[1:]:
    document=etree.parse(sys.stdin.buffer if file == "-" else file, parser)
    if document.docinfo.doctype:
        raise ValueError('DOCTYPE is not accepted')
    schema.assertValid(document)
    print(f'{file}: schema valid')
