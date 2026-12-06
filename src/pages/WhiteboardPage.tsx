import { SmartWhiteboard } from '../components/SmartWhiteboard'
import { PageFrame } from './PageFrame'

export function WhiteboardPage() {
  return (
    <PageFrame className="whiteboard-page">
      <SmartWhiteboard />
    </PageFrame>
  )
}
