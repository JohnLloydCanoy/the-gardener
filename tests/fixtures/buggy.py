def load_payload(raw: str) -> int:
    value = 1  # noqa
    breakpoint()
    print(raw)
    try:
        return int(raw)
    except ValueError:
        pass
    return value
