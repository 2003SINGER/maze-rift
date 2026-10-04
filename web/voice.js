// WebRTC media goes peer-to-peer. The game server relays signalling only.
export class Voice {
  constructor(send, notify) {
    this.send = send;
    this.notify = notify;
    this.stream = null;
    this.peers = new Map();
    this.iceServers = [];
  }
  async join(channel) {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        "麦克风需要 HTTPS 或 localhost。局域网语音请按部署文档配置 HTTPS。",
      );
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    this.joinStream(stream, channel);
  }
  joinStream(stream, channel) {
    this.stream = stream;
    this.send({ type: "voice_join", channel });
  }
  peer(id) {
    if (this.peers.has(id)) return this.peers.get(id);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audio = document.createElement("audio");
    audio.autoplay = true;
    audio.dataset.peer = id;
    document.body.append(audio);
    const entry = { pc, audio, ice: [] };
    this.peers.set(id, entry);
    this.stream
      ?.getTracks()
      .forEach((track) => pc.addTrack(track, this.stream));
    pc.onicecandidate = (e) => {
      if (e.candidate)
        this.send({
          type: "signal",
          target: id,
          payload: { candidate: e.candidate.toJSON() },
        });
    };
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0];
      audio.play().catch(() => this.notify("点击页面以允许播放队友语音"));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed")
        this.notify("语音连接失败；跨网络连接可能需要 TURN 服务");
    };
    return entry;
  }
  async handle(message) {
    if (message.type === "voice_left") {
      this.remove(message.id);
      return;
    }
    if (!this.stream) return;
    if (message.type === "voice_peers") {
      for (const id of message.ids) {
        const { pc } = this.peer(id);
        await pc.setLocalDescription(await pc.createOffer());
        this.send({
          type: "signal",
          target: id,
          payload: { description: pc.localDescription.toJSON() },
        });
      }
    } else if (message.type === "signal") {
      const entry = this.peer(message.source),
        { pc } = entry,
        payload = message.payload;
      if (payload.description) {
        await pc.setRemoteDescription(payload.description);
        for (const candidate of entry.ice) await pc.addIceCandidate(candidate);
        entry.ice = [];
        if (payload.description.type === "offer") {
          await pc.setLocalDescription(await pc.createAnswer());
          this.send({
            type: "signal",
            target: message.source,
            payload: { description: pc.localDescription.toJSON() },
          });
        }
      } else if (payload.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(payload.candidate);
        else entry.ice.push(payload.candidate);
      }
    }
  }
  remove(id) {
    const p = this.peers.get(id);
    if (p) {
      p.pc.close();
      p.audio.remove();
      this.peers.delete(id);
    }
  }
  leave(notify = true) {
    if (notify && this.stream) this.send({ type: "voice_leave" });
    for (const id of this.peers.keys()) this.remove(id);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
