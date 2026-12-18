import { useState } from 'react'
import { Modal, Platform, Pressable, Text, TextInput, View } from 'react-native'
import { styles } from '@eurydice/theme'

// A small modal text-input dialog. Electron doesn't support window.prompt(),
// so this replaces it. onSubmit receives the trimmed value; onCancel is called
// for Cancel / Escape / clicking the backdrop.
export function PromptDialog({ title, defaultValue = '', confirmLabel = 'Create', onSubmit, onCancel }) {
  const [value, setValue] = useState(defaultValue)

  function submit() {
    onSubmit(value.trim())
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.modalOverlay} onPress={onCancel} accessibilityRole="button">
        <Pressable style={styles.modal} onPress={() => {}}>
          <Text style={styles.modalTitle}>{title}</Text>
          <TextInput
            style={styles.modalInput}
            value={value}
            onChangeText={setValue}
            onSubmitEditing={submit}
            autoFocus
            // A phone has no Escape key; the Android back button closes the
            // dialog through the modal's own request.
            onKeyPress={(event) => {
              if (Platform.OS === 'web' && event.nativeEvent.key === 'Escape') {
                onCancel()
              }
            }}
          />
          <View style={styles.modalActions}>
            <Pressable
              style={({ hovered }) => [styles.btnIcon, hovered && styles.btnIconHovered]}
              onPress={onCancel}
              accessibilityRole="button"
            >
              {({ hovered }) => (
                <Text style={[styles.btnIconLabel, hovered && styles.btnIconLabelHovered]}>Cancel</Text>
              )}
            </Pressable>
            <Pressable
              style={({ hovered }) => [styles.btnIcon, styles.btnPrimary, hovered && styles.btnPrimaryHovered]}
              onPress={submit}
              accessibilityRole="button"
            >
              <Text style={styles.btnPrimaryLabel}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}
