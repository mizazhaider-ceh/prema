"""pefile oracle for the MIHx01 PE parser tests.

Reads a JSON request on stdin: {"file": path, "rvas": [...], "offsets": [...]}
and prints a JSON description of the file as pefile sees it.
"""
import json
import sys

import pefile


def num_fields(struct, skip=()):
    out = {}
    for k, v in struct.dump_dict().items():
        if k == 'Structure' or k in skip:
            continue
        raw = getattr(struct, k, None)
        out[k] = {'offset': v['FileOffset'], 'value': raw if isinstance(raw, int) else None}
    return out


def s(b):
    if b is None:
        return None
    if isinstance(b, bytes):
        return b.decode('latin-1')
    return b


def main():
    req = json.load(sys.stdin)
    data = open(req['file'], 'rb').read()
    pe = pefile.PE(data=data)
    oh = pe.OPTIONAL_HEADER
    res = {
        'warnings': pe.get_warnings(),
        'dos': num_fields(pe.DOS_HEADER),
        'file': num_fields(pe.FILE_HEADER),
        'optional': num_fields(oh),
        'dirs': [{'name': d.name, 'rva': d.VirtualAddress, 'size': d.Size} for d in oh.DATA_DIRECTORY],
        'sections': [
            {
                'name': sec.Name.rstrip(b'\0').decode('latin-1'),
                'fields': num_fields(sec, skip=('Name', 'Misc', 'Misc_PhysicalAddress')),
                'entropy': sec.get_entropy(),
            }
            for sec in pe.sections
        ],
        'entry': oh.AddressOfEntryPoint,
        'imphash': pe.get_imphash(),
        'overlay': pe.get_overlay_data_start_offset(),
    }
    res['imports'] = [
        {
            'dll': s(e.dll),
            'functions': [
                {'name': s(i.name), 'ordinal': i.ordinal, 'address': i.address, 'hint': i.hint, 'import_by_ordinal': i.import_by_ordinal}
                for i in e.imports
            ],
        }
        for e in getattr(pe, 'DIRECTORY_ENTRY_IMPORT', [])
    ]
    res['delay'] = [
        {'dll': s(e.dll), 'functions': [{'name': s(i.name), 'ordinal': i.ordinal, 'address': i.address} for i in e.imports]}
        for e in getattr(pe, 'DIRECTORY_ENTRY_DELAY_IMPORT', [])
    ]
    exp = getattr(pe, 'DIRECTORY_ENTRY_EXPORT', None)
    res['exports'] = None if exp is None else {
        'name': s(exp.name),
        'base': exp.struct.Base,
        'symbols': [{'name': s(x.name), 'ordinal': x.ordinal, 'address': x.address, 'forwarder': s(x.forwarder)} for x in exp.symbols],
    }
    # resources: leaves with type id
    leaves = []
    def walk(d, path):
        for e in d.entries:
            key = e.id if e.id is not None else str(e.name)
            if hasattr(e, 'directory'):
                walk(e.directory, path + [key])
            elif hasattr(e, 'data'):
                leaves.append({'path': path + [key], 'rva': e.data.struct.OffsetToData, 'size': e.data.struct.Size})
    if hasattr(pe, 'DIRECTORY_ENTRY_RESOURCE'):
        walk(pe.DIRECTORY_ENTRY_RESOURCE, [])
    res['resources'] = leaves
    strings = {}
    for fi in getattr(pe, 'FileInfo', []) or []:
        for entry in fi:
            for st in getattr(entry, 'StringTable', []) or []:
                for k, v in st.entries.items():
                    strings.setdefault(s(k), s(v))
    res['versionStrings'] = strings
    # TLS callbacks (pefile has no list; read the array as the loader does)
    tls = getattr(pe, 'DIRECTORY_ENTRY_TLS', None)
    cbs = []
    if tls is not None:
        t = tls.struct
        res['tls'] = {k: v['value'] for k, v in num_fields(t).items()}
        arr = t.AddressOfCallBacks
        if arr:
            rva = arr - oh.ImageBase
            w = 8 if pe.PE_TYPE == pefile.OPTIONAL_HEADER_MAGIC_PE_PLUS else 4
            for i in range(64):
                v = pe.get_qword_at_rva(rva + i * w) if w == 8 else pe.get_dword_at_rva(rva + i * w)
                if not v:
                    break
                cbs.append(v)
    else:
        res['tls'] = None
    res['tlsCallbacks'] = cbs
    dbg = []
    for d in getattr(pe, 'DIRECTORY_ENTRY_DEBUG', []):
        item = {'type': d.struct.Type, 'pdb': None, 'guid': None, 'age': None}
        e = d.entry
        if e is not None and hasattr(e, 'PdbFileName'):
            item['pdb'] = s(e.PdbFileName).rstrip('\0')
            item['age'] = e.Age
            if hasattr(e, 'Signature_Data1'):
                d4 = bytes([e.Signature_Data4, e.Signature_Data5]) + e.Signature_Data6
                item['guid'] = '{%08X-%04X-%04X-%s-%s}' % (
                    e.Signature_Data1, e.Signature_Data2, e.Signature_Data3, d4[:2].hex().upper(), d4[2:].hex().upper())
        dbg.append(item)
    res['debug'] = dbg
    rels = getattr(pe, 'DIRECTORY_ENTRY_BASERELOC', [])
    res['relocs'] = {'blocks': len(rels), 'entries': sum(len(b.entries) for b in rels)} if rels else None
    rich = getattr(pe, 'RICH_HEADER', None)
    res['rich'] = None if rich is None else {'key': rich.checksum, 'values': rich.values}
    res['isDll'] = pe.is_dll()
    res['is64'] = pe.PE_TYPE == pefile.OPTIONAL_HEADER_MAGIC_PE_PLUS
    # pefile 2024.8.26 does not parse the CLR header; report the directory entry instead.
    clr_dir = oh.DATA_DIRECTORY[14]
    res['clr'] = bool(clr_dir.VirtualAddress and clr_dir.Size)
    sec_dir = oh.DATA_DIRECTORY[4]
    res['security'] = {'offset': sec_dir.VirtualAddress, 'size': sec_dir.Size}

    conv_rva = []
    for r in req.get('rvas', []):
        try:
            conv_rva.append(pe.get_offset_from_rva(r))
        except pefile.PEFormatError:
            conv_rva.append(None)
    res['rvaToOffset'] = conv_rva
    res['offsetToRva'] = [pe.get_rva_from_offset(o) for o in req.get('offsets', [])]
    sec_rva = []
    for r in req.get('rvas', []):
        sec = pe.get_section_by_rva(r)
        sec_rva.append(None if sec is None else sec.Name.rstrip(b'\0').decode('latin-1'))
    res['sectionForRva'] = sec_rva
    json.dump(res, sys.stdout)


if __name__ == '__main__':
    main()
