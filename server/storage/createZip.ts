/**
 * Writes a ZIP file piece by piece (Node has no ZIP writer of its own). Only
 * one bill is in memory at a time, so a large archive cannot fill the server.
 */
import { crc32, deflateRaw } from "node:zlib";
import { promisify } from "node:util";

export type ZipEntry = { name: string; bytes: Uint8Array };

const deflate = promisify(deflateRaw) as (bytes: Uint8Array) => Promise<Buffer>;

/** ZIP version 2.0, file names in UTF-8, packed with Deflate. */
const VERSION = 20;
const UTF8_NAMES = 0x0800;
const DEFLATE = 8;

/** Date and time in the packed format ZIP uses. */
function toDosDateTime(date: Date): { time: number; day: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** Yields the bytes of a ZIP with all entries; names must be unique. */
export async function* createZip(entries: AsyncIterable<ZipEntry>): AsyncGenerator<Uint8Array> {
  const { time, day } = toDosDateTime(new Date());
  const directory: Buffer[] = [];
  let offset = 0;

  for await (const { name, bytes } of entries) {
    const fileName = Buffer.from(name, "utf8");
    const packed = await deflate(bytes);

    // These 26 bytes describe the file in front of its data and again in the directory at the end.
    const facts = Buffer.alloc(26);
    facts.writeUInt16LE(VERSION, 0);
    facts.writeUInt16LE(UTF8_NAMES, 2);
    facts.writeUInt16LE(DEFLATE, 4);
    facts.writeUInt16LE(time, 6);
    facts.writeUInt16LE(day, 8);
    facts.writeUInt32LE(crc32(bytes), 10);
    facts.writeUInt32LE(packed.length, 14);
    facts.writeUInt32LE(bytes.length, 18);
    facts.writeUInt16LE(fileName.length, 22);

    const position = Buffer.alloc(14); // comment, disk and attributes stay 0; the last 4 bytes say where the file starts
    position.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, VERSION, 0]), facts, position, fileName]));

    const header = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), facts, fileName]);
    offset += header.length + packed.length;
    yield header;
    yield packed;
  }

  const list = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.set([0x50, 0x4b, 5, 6]);
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  yield list;
  yield end;
}
