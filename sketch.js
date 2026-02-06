// 靈 © 2024-01-30 by Zaron Chen is licensed under CC BY-NC-SA 3.0. To view a copy of this license, visit https://creativecommons.org/licenses/by-nc-sa/3.0/
//
// Special thanks for inspiration:
//     https://gpfault.net/posts/webgl2-particles.txt.html

import { UPDATE_VERT, UPDATE_FRAG } from "./shaderSource.js"
import { RENDER_VERT, RENDER_FRAG } from "./shaderSource.js"
import Olon, { Data } from "https://cdn.jsdelivr.net/npm/olon@0.0.0/src/Olon.js"
import { random, floor, min } from "./tools.js"

const MAX_AMOUNT = 1000000
const MIN_AGE = 3.01
const MAX_AGE = 2.15
const TARGET_AMOUNT = 200000
const AUDIO_URL = "./audio.mp3"
const AUDIO_SMOOTHING = 0.85

const ol = Olon(1020, 1020)
ol.enableCanvas2D()

ol.blend({
	sfactor: ol.SRC_ALPHA,
	dfactor: ol.ONE_MINUS_SRC_ALPHA,
})
ol.enableBlend()

const TFV = ["vPosition", "vAge", "vLife", "vVel"]
const updateProgram = ol.createProgram(UPDATE_VERT, UPDATE_FRAG, TFV)
const renderProgram = ol.createProgram(RENDER_VERT, RENDER_FRAG)

const aPosition = { name: "aPosition", unit: "f32", size: 2 }
const aAge = { name: "aAge", unit: "f32", size: 1 }
const aLife = { name: "aLife", unit: "f32", size: 1 }
const aVel = { name: "aVel", unit: "f32", size: 2 }
const attributes = [aPosition, aAge, aLife, aVel]

const particleData = []
for (let i = 0; i < MAX_AMOUNT; i++) {
	const life = random(MIN_AGE, MAX_AGE)
	particleData.push(0, 0) // aPosition
	particleData.push(life + 1) // aAge
	particleData.push(life) // aLife
	particleData.push(0, 0) // aVel
}
const initData = Data(particleData)

const buffer0 = ol.createBuffer(initData, ol.STREAM_DRAW)
const buffer1 = ol.createBuffer(initData, ol.STREAM_DRAW)

const vao0 = ol.createVAO(updateProgram, {
	buffer: buffer0,
	stride: 4 * 6,
	attributes,
})
const vao1 = ol.createVAO(updateProgram, {
	buffer: buffer1,
	stride: 4 * 6,
	attributes,
})

const buffers = [buffer0, buffer1]
const vaos = [vao0, vao1]
let [read, write] = [0, 1]
let [lastTime, bornAmount] = [0, 0]
let simTime = 0

let audioLevel = 0
let audioReady = false
let audioPlaying = false
let analyser = null
let freqData = null
let audioCtx = null
let audioEl = null

const setupAudio = () => {
	audioEl = new Audio()
	audioEl.src = AUDIO_URL
	audioEl.loop = true
	audioEl.preload = "auto"

	const startAudio = async () => {
		if (!audioCtx) {
			audioCtx = new (window.AudioContext || window.webkitAudioContext)()
		}
		if (!analyser) {
			analyser = audioCtx.createAnalyser()
			analyser.fftSize = 1024
			analyser.smoothingTimeConstant = AUDIO_SMOOTHING
			freqData = new Uint8Array(analyser.frequencyBinCount)
			const source = audioCtx.createMediaElementSource(audioEl)
			source.connect(analyser)
			analyser.connect(audioCtx.destination)
		}

		try {
			await audioCtx.resume()
			await audioEl.play()
			audioPlaying = true
		} catch {
			document.body.addEventListener("pointerdown", startAudio, { once: true })
		}
	}

	audioEl.addEventListener("canplaythrough", () => {
		audioReady = true
		startAudio()
	})

	audioEl.addEventListener("ended", () => {
		audioPlaying = false
	})
}

setupAudio()

ol.uniform("uRandom", [random() * 1024, random() * 3953])

ol.render(() => {
	const baseTime = ol.frame / 60
	const baseDelta = baseTime - lastTime
	lastTime = baseTime

	if (bornAmount === 0) {
		bornAmount = min(MAX_AMOUNT, TARGET_AMOUNT)
	}

	if (audioReady && audioPlaying && analyser && freqData) {
		analyser.getByteFrequencyData(freqData)
		let sum = 0
		for (let i = 0; i < freqData.length; i++) sum += freqData[i]
		audioLevel = (sum / freqData.length) / 255
	} else {
		audioLevel *= 0.95
	}

	const speed = audioReady && audioPlaying ? 0.15 + audioLevel * 2.0 : 0
	const timeDelta = baseDelta * speed
	simTime += timeDelta

	ol.clearColor(0, 0, 0, 0.60)
	ol.clearDepth()

	ol.use({ program: updateProgram }).run(() => {
		ol.transformFeedback(vaos[read], buffers[write], ol.POINTS, () => {
			ol.uniform("uTimeDelta", timeDelta)
			ol.uniform("uTime", simTime)
			ol.uniform("uAudioLevel", audioLevel)
			ol.points(0, bornAmount)
		})
	})

	ol.use({
		program: renderProgram,
		VAO: vaos[write],
	}).run(() => ol.points(0, bornAmount))

	// swap
	;[read, write] = [write, read]
})
