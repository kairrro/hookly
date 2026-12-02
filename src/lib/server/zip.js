import { crc32 } from 'node:zlib';

const utf8Names = 0x0800;

function dosDate(date) {
	const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
	const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
	return { time, day };
}

// A zip without compression, which video and audio would not benefit from. Good for files under 4 GB.
export function zip(entries, date = new Date()) {
	const { time, day } = dosDate(date);
	const files = [];
	const directory = [];
	let offset = 0;

	for (const { name, data } of entries) {
		const label = Buffer.from(name, 'utf8');
		const checksum = crc32(data);

		const header = Buffer.alloc(30);
		header.writeUInt32LE(0x04034b50, 0);
		header.writeUInt16LE(20, 4);
		header.writeUInt16LE(utf8Names, 6);
		header.writeUInt16LE(time, 10);
		header.writeUInt16LE(day, 12);
		header.writeUInt32LE(checksum, 14);
		header.writeUInt32LE(data.length, 18);
		header.writeUInt32LE(data.length, 22);
		header.writeUInt16LE(label.length, 26);
		files.push(header, label, data);

		const record = Buffer.alloc(46);
		record.writeUInt32LE(0x02014b50, 0);
		record.writeUInt16LE(20, 4);
		record.writeUInt16LE(20, 6);
		record.writeUInt16LE(utf8Names, 8);
		record.writeUInt16LE(time, 12);
		record.writeUInt16LE(day, 14);
		record.writeUInt32LE(checksum, 16);
		record.writeUInt32LE(data.length, 20);
		record.writeUInt32LE(data.length, 24);
		record.writeUInt16LE(label.length, 28);
		record.writeUInt32LE(offset, 42);
		directory.push(record, label);

		offset += header.length + label.length + data.length;
	}

	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(
		directory.reduce((total, part) => total + part.length, 0),
		12
	);
	end.writeUInt32LE(offset, 16);

	return Buffer.concat([...files, ...directory, end]);
}
