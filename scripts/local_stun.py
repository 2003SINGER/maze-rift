"""Loopback-only RFC 5389 Binding responder for reproducible WebRTC self-tests.

Not a public STUN/TURN deployment. It lets synthetic-track browser tests get a
loopback srflx candidate without depending on local mDNS or an external service.
"""

import asyncio
import ipaddress
import struct

MAGIC = 0x2112A442


class Binding(asyncio.DatagramProtocol):
    def connection_made(self, transport):
        self.transport = transport

    def datagram_received(self, data, address):
        if len(data) < 20:
            return
        kind, length, magic, transaction = struct.unpack("!HHI12s", data[:20])
        if kind != 1 or magic != MAGIC or len(data) < 20 + length:
            return
        ip = int(ipaddress.IPv4Address(address[0])) ^ MAGIC
        value = struct.pack("!BBHI", 0, 1, address[1] ^ (MAGIC >> 16), ip)
        attribute = struct.pack("!HH", 0x0020, len(value)) + value
        self.transport.sendto(
            struct.pack("!HHI12s", 0x0101, len(attribute), MAGIC, transaction) + attribute,
            address,
        )


async def main():
    transport, _ = await asyncio.get_running_loop().create_datagram_endpoint(
        Binding, local_addr=("127.0.0.1", 3478)
    )
    print("Loopback test STUN: 127.0.0.1:3478", flush=True)
    try:
        await asyncio.Future()
    finally:
        transport.close()


if __name__ == "__main__":
    asyncio.run(main())
