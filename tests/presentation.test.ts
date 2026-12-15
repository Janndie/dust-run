import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Drive } from '../src/physics'
import { Camera } from '../src/camera'

test('showroom-to-race camera transition does not snap the vehicle framing', () => {
  const drive = new Drive(1)
  const camera = new Camera()
  const aspect = 16 / 9

  camera.update(drive, true, 0, 1 / 60, aspect, drive.renderPose(1))
  const showroomPosition = camera.eye.position.clone()

  camera.update(drive, false, 1 / 60, 1 / 60, aspect, drive.renderPose(1))
  const firstRacePosition = camera.eye.position.clone()

  assert(
    showroomPosition.distanceTo(firstRacePosition) < 6,
    'camera should blend between showroom and race framing instead of snapping',
  )

  for (let frame = 2; frame <= 90; frame++) {
    camera.update(drive, false, frame / 60, 1 / 60, aspect, drive.renderPose(1))
  }
  assert(camera.eye.position.x !== showroomPosition.x)
})
