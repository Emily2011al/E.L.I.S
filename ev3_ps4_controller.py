import pygame
import ev3_dc as ev3
import time

# -----------------------------
# CONFIGURATION
# -----------------------------

EV3_MAC = "00:16:53:3d:79:d8"  # Replace with your EV3 address

LEFT_MOTOR_PORT_BACK = ev3.PORT_A
LEFT_MOTOR_PORT_FRONT = ev3.PORT_B
RIGHT_MOTOR_PORT_FRONT = ev3.PORT_C
RIGHT_MOTOR_PORT_BACK = ev3.PORT_D

MAX_SPEED = 100      # Maximum motor power (%)
DEADZONE = 0.12      # Ignore small joystick movements

COMMAND_INTERVAL = 0.15
COMMAND_DURATION = 0.50

# -----------------------------
# MOTOR CONTROL
# -----------------------------

def set_motor(motor, value):
    value = max(-MAX_SPEED, min(MAX_SPEED, value))

    if abs(value) < 3:
        motor.stop()
        return

    direction = 1 if value > 0 else -1

    motor.start_move_for(
        COMMAND_DURATION,
        speed=abs(value),
        direction=direction,
        ramp_up_time=0,
        ramp_down_time=0
    )


def read_stick(controller, axis):
    value = -controller.get_axis(axis)

    if abs(value) < DEADZONE:
        return 0

    # Rescale joystick outside the deadzone
    value = (
        (abs(value) - DEADZONE) / (1 - DEADZONE)
    ) * (1 if value > 0 else -1)

    return round(value * MAX_SPEED)


# -----------------------------
# MAIN PROGRAM
# -----------------------------

pygame.init()
pygame.joystick.init()

if pygame.joystick.get_count() == 0:
    raise RuntimeError("No PS4 controller detected!")

controller = pygame.joystick.Joystick(0)
controller.init()

print("PS4 controller detected:", controller.get_name())
print("Connecting to EV3...")

brick = ev3.EV3(
    protocol=ev3.BLUETOOTH,
    host=EV3_MAC
)

left_motor_back = ev3.Motor(
    LEFT_MOTOR_PORT_BACK,
    ev3_obj=brick
)

left_motor_front = ev3.Motor(
    LEFT_MOTOR_PORT_FRONT,
    ev3_obj=brick
)

right_motor_front = ev3.Motor(
    RIGHT_MOTOR_PORT_FRONT,
    ev3_obj=brick
)

right_motor_back = ev3.Motor(
    RIGHT_MOTOR_PORT_BACK,
    ev3_obj=brick
)
print("Connected! Tank drive ready.")
print("Press CTRL+C to exit.")

last_update = 0

try:
    while True:
        pygame.event.pump()

        # Left and right stick vertical axes
        left_speed_front = (read_stick(controller, 1))
        left_speed_back = -(read_stick(controller, 1))
        right_speed_front = (read_stick(controller, 3))
        right_speed_back = -(read_stick(controller, 3))

        # Refresh motor commands periodically
        now = time.monotonic()

        if now - last_update >= COMMAND_INTERVAL:
            set_motor(left_motor_front, left_speed_front)
            set_motor(left_motor_back, left_speed_back)
            set_motor(right_motor_front, right_speed_front)
            set_motor(right_motor_back, right_speed_back)
            last_update = now

        time.sleep(0.01)

except KeyboardInterrupt:
    print("\nStopping robot...")

finally:
    try:
        left_motor_front.stop()
        left_motor_back.stop()
        right_motor_front.stop()
        right_motor_back.stop()
    except Exception:
        pass

    pygame.quit()
    print("Controller stopped.")